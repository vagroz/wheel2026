import { expect, it, vi } from "vitest";
import { validOffer } from "../src/support";
import worker, { prepare } from "../worker/index";

vi.mock("../worker/admin.html", () => ({ default: "admin" }));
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
const run = (path: string) =>
	worker.fetch(new Request("https://example.org" + path), {
		ACCESS_ISSUER: "",
		ACCESS_AUD: "",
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
