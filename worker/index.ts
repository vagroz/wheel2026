import { createRemoteJWKSet, jwtVerify } from "jose";
import qrcode from "qrcode-generator";
import admin from "./admin.html";

interface Env {
	PUBLIC_LIMIT: {
		limit(params: { key: string }): Promise<{ success: boolean }>;
	};
	DB: {
		prepare(sql: string): {
			bind(...values: (number | string)[]): { run(): Promise<unknown> };
			first(): Promise<Record<string, unknown> | null>;
			run(): Promise<unknown>;
		};
	};
	ACCESS_ISSUER: string;
	ACCESS_AUD: string;
	LOCAL_ADMIN?: string;
}

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;
async function authorized(request: Request, env: Env) {
	const issuer = env.ACCESS_ISSUER;
	const token = request.headers.get("Cf-Access-Jwt-Assertion");
	if (env.LOCAL_ADMIN === "1" && new URL(request.url).hostname === "127.0.0.1")
		return true;
	if (!issuer || !env.ACCESS_AUD || !token) return false;
	keys ??= createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
	try {
		await jwtVerify(token, keys, {
			issuer,
			audience: env.ACCESS_AUD,
			algorithms: ["RS256"],
			requiredClaims: ["exp"],
		});
		return true;
	} catch {
		return false;
	}
}

export function prepare(input: unknown, now: number) {
	if (!input || typeof input !== "object") return;
	const { description, url, expiresAt } = input as Record<string, unknown>;
	if (
		typeof description !== "string" ||
		!description.trim() ||
		description.length > 240 ||
		typeof url !== "string" ||
		typeof expiresAt !== "number" ||
		!Number.isSafeInteger(expiresAt) ||
		expiresAt <= now ||
		expiresAt > 8640000000000000
	)
		return;
	const link = URL.parse(url);
	if (
		!link ||
		link.protocol !== "https:" ||
		link.username ||
		link.password ||
		link.href.length > 1024
	)
		return;
	const code = qrcode(0, "M");
	code.addData(link.href);
	code.make();
	return {
		description: description.trim(),
		url: link.href,
		expiresAt,
		qr: code.createDataURL(3),
	};
}
const headers = {
	"Cache-Control": "no-store",
	"X-Frame-Options": "DENY",
	"Referrer-Policy": "no-referrer",
};
export default {
	async fetch(request: Request, env: Env) {
		const { pathname, origin } = new URL(request.url);
		const method = request.method;
		const read = () =>
			env.DB.prepare(
				"SELECT description,url,expiresAt,qr FROM support WHERE id=1",
			).first();
		if (pathname === "/v1/support" && method === "GET") {
			const { success } = await env.PUBLIC_LIMIT.limit({
				key: request.headers.get("CF-Connecting-IP") ?? "unknown",
			});
			if (!success)
				return new Response(null, {
					status: 429,
					headers: {
						...headers,
						"Retry-After": "60",
						"Access-Control-Allow-Origin": "*",
					},
				});
			const row = await read();
			const now = Date.now();
			return Response.json(
				row && Number(row.expiresAt) > now
					? { active: true, ...row, now }
					: { active: false },
				{ headers: { ...headers, "Access-Control-Allow-Origin": "*" } },
			);
		}
		if (
			!(pathname === "/admin" || pathname.startsWith("/admin/")) ||
			!(await authorized(request, env))
		)
			return new Response(null, { status: 403, headers });
		if (pathname === "/admin" && method === "GET")
			return new Response(admin, {
				headers: { ...headers, "Content-Type": "text/html;charset=utf-8" },
			});
		if (pathname === "/admin/current" && method === "GET")
			return Response.json(await read(), { headers });
		if (
			method !== "POST" ||
			request.headers.get("Origin") !== origin ||
			request.headers.get("Content-Type") !== "application/json"
		)
			return new Response(null, { status: 403 });
		if (pathname === "/admin/remove") {
			await env.DB.prepare("DELETE FROM support WHERE id=1").run();
			return Response.json(null, { headers });
		}
		if (pathname !== "/admin/save" && pathname !== "/admin/preview")
			return new Response(null, { status: 404 });
		const item = prepare(await request.json().catch(() => null), Date.now());
		if (!item) return new Response(null, { status: 400 });
		if (pathname === "/admin/save")
			await env.DB.prepare(
				"INSERT OR REPLACE INTO support(id,description,url,expiresAt,qr) VALUES(1,?,?,?,?)",
			)
				.bind(item.description, item.url, item.expiresAt, item.qr)
				.run();
		return Response.json(item, { headers });
	},
};
