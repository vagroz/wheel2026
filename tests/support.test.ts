import { expect, it, vi } from "vitest";
import { validOffer, watchSupport } from "../src/support";
import worker, { prepare } from "../worker/index";

vi.mock("../worker/admin.html", () => ({ default: "admin" }));
vi.mock("../worker/login.html", () => ({ default: "login" }));
const input = {
	description: "Пример",
	url: "https://example.org/a",
	expiresAt: 2000,
};
it("генерирует QR и проверяет срок", () => {
	const record = prepare(input, 1000);
	expect(validOffer({ ...record, now: 1000 })).toBe(true);
	expect(validOffer({ ...record, now: 2000 })).toBe(false);
	expect(prepare(input, 2000)).toBeUndefined();
});
it.each([
	"javascript:alert(1)",
	"http://example.org",
	"https://user@example.org",
	"",
])("отклоняет ссылку %s", (url) => {
	expect(prepare({ ...input, url }, 1000)).toBeUndefined();
});
const run = (path: string, success = true) =>
	worker.fetch(new Request("https://example.org" + path), {
		PUBLIC_LIMIT: { limit: async () => ({ success }) },
		LOGIN_LIMIT: { limit: vi.fn() },
		DB: {
			prepare: () => ({
				first: async () => input,
				run: vi.fn(),
				bind: vi.fn(),
			}),
		},
	});
it("не возвращает истёкшую ссылку", async () => {
	const response = await run("/v1/support");
	expect(await response.json()).toEqual({ active: false });
	expect(response.headers.get("cache-control")).toBe("no-store");
});
it("закрывает админку без настроек доступа", async () => {
	expect((await run("/admin")).status).toBe(403);
	expect((await run("/admin/current")).status).toBe(403);
});
it("ограничивает частые запросы только к публичному API", async () => {
	const response = await run("/v1/support", false);
	expect(response.status).toBe(429);
	expect(response.headers.get("retry-after")).toBe("60");
	expect((await run("/admin", false)).status).toBe(403);
});
it("не принимает локальный режим за авторизацию на рабочем домене", async () => {
	const r = await worker.fetch(
		new Request("https://example.org/admin", {
			headers: { "Cf-Access-Jwt-Assertion": "invalid" },
		}),
		{
			LOCAL_ADMIN: "1",
			LOGIN_LIMIT: { limit: vi.fn() },
			PUBLIC_LIMIT: { limit: vi.fn() },
			DB: { prepare: vi.fn() },
		},
	);
	expect(r.status).toBe(403);
});

it("сохраняет QR при сбое после возврата и скрывает по исходному сроку", async () => {
	vi.useFakeTimers();
	const doc = new EventTarget();
	vi.stubGlobal("document", doc);
	vi.stubGlobal("window", globalThis);
	vi.stubGlobal("__SUPPORT_API__", "https://example.org/v1/support");
	const item = {
		...prepare({ ...input, expiresAt: 341000 }, 1000),
		active: true,
		now: 1000,
	};
	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce(Response.json(item))
			.mockRejectedValue(Error()),
	);
	const render = vi.fn();
	const stop = watchSupport(render);
	try {
		await vi.advanceTimersByTimeAsync(500);
		doc.dispatchEvent(new Event("visibilitychange"));
		await vi.advanceTimersByTimeAsync(299499);
		expect(fetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(fetch).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(29999);
		expect(fetch).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(10000);
		expect(fetch).toHaveBeenCalledTimes(3);
		expect(render).toHaveBeenCalledExactlyOnceWith(item, false);
		await vi.advanceTimersByTimeAsync(1);
		expect(render).toHaveBeenCalledWith(null, false);
	} finally {
		stop();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	}
});
