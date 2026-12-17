import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { wheelId, wheelUrl } from "../src/integration";
import { runSeries } from "../src/series";

const request = vi.fn<typeof fetch>();
const panel = {
	status: vi.fn(),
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
	expect(panel.append).toHaveBeenLastCalledWith("Приз", "20");
	expect(panel.status).toHaveBeenLastCalledWith("Готово. Подтверждено 2 из 2.");
});
it("учитывает ответ в полёте после остановки", async () => {
	let stopped = false;
	request.mockResolvedValueOnce(success());
	const series = runSeries(3, { ...panel, stopped: () => stopped });
	stopped = true;
	await series;
	expect(request).toHaveBeenCalledTimes(1);
	expect(panel.status).toHaveBeenLastCalledWith(
		"Остановлено. Подтверждено 1 из 3.",
	);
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
