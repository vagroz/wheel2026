import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { wheelId, wheelUrl } from "../src/integration";
import { runSeries } from "../src/series";

const request = vi.fn<typeof fetch>();
const panel = {
	status: vi.fn(),
	progress: vi.fn(),
	append: vi.fn(),
	stopped: () => false,
	connected: () => true,
};
function success(coins = 30, price = 10) {
	return Response.json({
		result: {
			wheelId,
			wheelResponse: { spin_cost: price },
			spinResponse: {
				type: "success",
				enable_to_spin: true,
				need_refresh: false,
				coins,
				reward: { title: "Приз" },
			},
		},
	});
}
beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("location", new URL(`${wheelUrl}?test`));
	vi.stubGlobal("window", { state: { user: { sk: "test" } } });
	vi.stubGlobal("fetch", request);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

it("запрашивает актуальный ключ и выдерживает интервал", async () => {
	request.mockResolvedValueOnce(success()).mockResolvedValueOnce(success(20));
	const series = runSeries(2, panel);
	await vi.advanceTimersByTimeAsync(999);
	expect(request).toHaveBeenCalledTimes(1);
	vi.stubGlobal("window", { state: { user: { sk: "next" } } });
	await vi.advanceTimersByTimeAsync(1);
	await series;
	expect(request.mock.calls[1]?.[1]).toMatchObject({
		method: "POST",
		headers: { Sk: "next" },
		credentials: "same-origin",
		redirect: "error",
	});
	expect(panel.append).toHaveBeenLastCalledWith("Приз", 20);
	expect(panel.progress.mock.calls).toEqual([
		[0, 2],
		[1, 2],
		[2, 2],
	]);
	expect(panel.status).not.toHaveBeenCalled();
});
it("учитывает ответ в полёте после остановки", async () => {
	let stopped = false;
	request.mockResolvedValueOnce(success());
	const series = runSeries(3, { ...panel, stopped: () => stopped });
	stopped = true;
	await series;
	expect(request).toHaveBeenCalledTimes(1);
	expect(panel.progress).toHaveBeenLastCalledWith(1, 3);
	expect(panel.status).toHaveBeenLastCalledWith("Остановлено.");
});
it.each([
	success(9),
	success(30, 11),
	Response.json({ result: { spinResponse: { type: "success" } } }),
])("останавливается при недостатке монет или изменении условий", async (response) => {
	request.mockResolvedValueOnce(response);
	await runSeries(2, panel);
	expect(request).toHaveBeenCalledTimes(1);
	expect(panel.append).toHaveBeenCalledTimes(1);
});
it.each([
	new Response(null, { status: 403 }),
	new Response(null, { status: 500 }),
	new Response("???"),
	Response.json({}),
])("не повторяет неподтверждённое вращение", async (response) => {
	request.mockResolvedValueOnce(response);
	await runSeries(2, panel);
	expect(request).toHaveBeenCalledTimes(1);
	expect(panel.append).not.toHaveBeenCalled();
});
it("не повторяет запрос после тайм-аута", async () => {
	request.mockRejectedValueOnce(new DOMException("", "TimeoutError"));
	await runSeries(2, panel);
	expect(request).toHaveBeenCalledTimes(1);
	expect(panel.status).toHaveBeenLastCalledWith(
		expect.stringContaining("Результат неизвестен"),
	);
});
it("не отправляет запрос без ключа", async () => {
	vi.stubGlobal("window", {});
	await runSeries(1, panel);
	expect(request).not.toHaveBeenCalled();
});
it("прекращает серию при смене страницы", async () => {
	request.mockResolvedValueOnce(success());
	const series = runSeries(2, panel);
	vi.stubGlobal("location", new URL(`${wheelUrl}-other`));
	await vi.advanceTimersByTimeAsync(1000);
	await series;
	expect(request).toHaveBeenCalledTimes(1);
});

it("после третьего приза показывает причину и только разрешённые поля", async () => {
	const data = await success().json();
	Object.assign(data.result.spinResponse, {
		need_refresh: true,
		enable_to_spin: false,
		privateValue: "private",
	});
	request
		.mockResolvedValueOnce(success())
		.mockResolvedValueOnce(success())
		.mockResolvedValueOnce(Response.json(data));
	const series = runSeries(4, panel);
	await vi.advanceTimersByTimeAsync(4000);
	await series;
	expect(request).toHaveBeenCalledTimes(3);
	expect(panel.progress).toHaveBeenLastCalledWith(3, 4);
	expect(panel.status).toHaveBeenCalledWith(
		"Обновите страницу. Сервер запретил следующее вращение.",
		`enable_to_spin: false\nneed_refresh: true\nwheelId: ${wheelId}\nspin_cost: 10\ncoins: 30`,
	);
});

it("продолжает серию после третьего приза без need_refresh", async () => {
	const data = await success().json();
	delete data.result.spinResponse.need_refresh;
	request
		.mockResolvedValueOnce(success(50))
		.mockResolvedValueOnce(success(40))
		.mockResolvedValueOnce(Response.json(data))
		.mockResolvedValueOnce(success(20));
	const series = runSeries(4, panel);
	await vi.advanceTimersByTimeAsync(3000);
	await series;
	expect(request).toHaveBeenCalledTimes(4);
	expect(panel.progress).toHaveBeenLastCalledWith(4, 4);
	expect(panel.status).not.toHaveBeenCalled();
});

it.each([
	true,
	null,
	0,
	"false",
])("останавливается при need_refresh = %j", async (refresh) => {
	const data = await success().json();
	data.result.spinResponse.need_refresh = refresh;
	request.mockResolvedValueOnce(Response.json(data));
	const series = runSeries(2, panel);
	await vi.advanceTimersByTimeAsync(1000);
	await series;
	expect(request).toHaveBeenCalledTimes(1);
	expect(panel.status).toHaveBeenCalledWith(
		refresh === true
			? "Обновите страницу."
			: "Не удалось проверить, нужно ли обновить страницу.",
		expect.stringContaining("need_refresh:"),
	);
});

it("без need_refresh учитывает запрет следующего вращения", async () => {
	const data = await success().json();
	delete data.result.spinResponse.need_refresh;
	data.result.spinResponse.enable_to_spin = false;
	request.mockResolvedValueOnce(Response.json(data));
	const series = runSeries(2, panel);
	await vi.advanceTimersByTimeAsync(1000);
	await series;
	expect(request).toHaveBeenCalledTimes(1);
	expect(panel.status).toHaveBeenCalledWith(
		"Сервер запретил следующее вращение.",
		expect.stringContaining("need_refresh: нет поля"),
	);
});
