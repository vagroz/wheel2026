import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect, it, vi } from "vitest";
import worker from "../worker/index";

vi.mock("../worker/admin.html", () => ({ default: "admin" }));
vi.mock("../worker/login.html", () => ({ default: "{{nonce}}" }));
vi.mock("jose", async (importOriginal) => {
	const lib = await importOriginal<typeof import("jose")>();
	return {
		...lib,
		createRemoteJWKSet:
			() =>
			(...args: Parameters<ReturnType<typeof createLocalJWKSet>>) =>
				verify(...args),
	};
});
const pair = await generateKeyPair("RS256");
const verify = createLocalJWKSet({ keys: [await exportJWK(pair.publicKey)] });
const origin = "https://example.org";
function setup(owner = "owner") {
	const sessions = new Map<string, number>();
	const env = {
		OWNER_ID: owner,
		CLIENT_ID: "client",
		PUBLIC_LIMIT: { limit: vi.fn() },
		LOGIN_LIMIT: { limit: async () => ({ success: true }) },
		DB: {
			prepare: (sql: string) => ({
				first: async () => null,
				run: vi.fn(),
				bind: (...args: (string | number)[]) => ({
					first: async () => Number(sessions.get(String(args[0]))) > Date.now(),
					run: async () => {
						if (sql.startsWith("INSERT"))
							sessions.set(String(args[0]), Number(args[2]));
						if (sql.includes("DELETE") && sql.includes("digest"))
							sessions.delete(String(args[0]));
					},
				}),
			}),
		},
	};
	function call(path: string, cookie = "", body?: string) {
		return worker.fetch(
			new Request(origin + path, {
				method: body ? "POST" : "GET",
				headers: { origin, cookie, "Content-Type": "application/json" },
				body,
			}),
			env,
		);
	}
	async function login(sub: string, aud = "client", wrongNonce = false) {
		const page = await call("/admin");
		const nonce = await page.text();
		const credential = await new SignJWT({
			nonce: wrongNonce ? "other" : nonce,
		})
			.setSubject(sub)
			.setIssuer("https://accounts.google.com")
			.setAudience(aud)
			.setIssuedAt()
			.setExpirationTime("5m")
			.setProtectedHeader({ alg: "RS256" })
			.sign(pair.privateKey);
		return call(
			"/admin/login",
			page.headers.get("set-cookie")?.split(";")[0],
			JSON.stringify({ credential }),
		);
	}
	return { login, call };
}
it("не назначает первого посетителя владельцем", async () => {
	const r = await setup("").login("visitor");
	expect(r.status).toBe(403);
	expect(r.headers.has("set-cookie")).toBe(false);
	expect(await r.json()).toEqual({ subject: "visitor" });
});
it("отклоняет чужую учётную запись, неверную аудиторию и подмену nonce", async () => {
	const { login } = setup();
	expect((await login("visitor")).status).toBe(403);
	expect((await login("owner", "wrong")).status).toBe(403);
	expect((await login("owner", "client", true)).status).toBe(403);
});
it("отзывает сессию при выходе и ограничивает срок семью днями", async () => {
	const { call, login } = setup();
	const r = await login("owner");
	expect(r.status).toBe(204);
	const cookie = r.headers.get("set-cookie")?.split(";")[0];
	expect((await call("/admin/current", cookie)).status).toBe(200);
	await call("/admin/logout", cookie, "{}");
	expect((await call("/admin/current", cookie)).status).toBe(403);
	const next = (await login("owner")).headers.get("set-cookie")?.split(";")[0];
	vi.useFakeTimers();
	try {
		vi.advanceTimersByTime(7 * 86400000 + 1);
		expect((await call("/admin/current", next)).status).toBe(403);
	} finally {
		vi.useRealTimers();
	}
});
