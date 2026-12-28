import qrcode from "qrcode-generator";
import admin from "./admin.html";
import { identity } from "./identity";
import login from "./login.html";

interface Env {
	PUBLIC_LIMIT: {
		limit(params: { key: string }): Promise<{ success: boolean }>;
	};
	DB: {
		prepare(sql: string): {
			bind(...values: (number | string)[]): {
				run(): Promise<unknown>;
				first(): Promise<unknown>;
			};
			first(): Promise<Record<string, unknown> | null>;
			run(): Promise<unknown>;
		};
	};
	CLIENT_ID?: string;
	OWNER_ID?: string;
	LOGIN_LIMIT: Env["PUBLIC_LIMIT"];
	LOCAL_ADMIN?: string;
}
const duration = 7 * 86400;
const cookie = (name: string, value: string, seconds: number) =>
	`__Host-${name}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${seconds}`;
function value(request: Request, name: string) {
	return request.headers
		.get("Cookie")
		?.split(/;\s*/)
		.find((v) => v.startsWith(`__Host-${name}=`))
		?.split("=")[1];
}
async function digest(key: string) {
	const bytes = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(key),
	);
	return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
async function signIn(request: Request, env: Env) {
	const { success } = await env.LOGIN_LIMIT.limit({
		key: request.headers.get("CF-Connecting-IP") ?? "unknown",
	});
	if (!success)
		return new Response(null, {
			status: 429,
			headers: { ...headers, "Retry-After": "60" },
		});
	const nonce = value(request, "challenge");
	const denied = () => Response.json({}, { status: 403, headers });
	if (
		!nonce ||
		!env.CLIENT_ID ||
		Number(request.headers.get("Content-Length")) > 16000
	)
		return denied();
	let subject: string;
	try {
		const { credential } = (await request.json()) as { credential: string };
		subject = await identity(credential, env.CLIENT_ID, nonce);
	} catch {
		return denied();
	}
	if (!env.OWNER_ID)
		return Response.json({ subject }, { status: 403, headers });
	if (subject !== env.OWNER_ID) return denied();
	const key = crypto.randomUUID();
	const now = Date.now();
	await env.DB.prepare("DELETE FROM sessions WHERE expires<=?").bind(now).run();
	await env.DB.prepare("INSERT INTO sessions VALUES(?,?,?)")
		.bind(await digest(key), subject, now + duration * 1000)
		.run();
	const response = new Response(null, { status: 204, headers });
	response.headers.append("Set-Cookie", cookie("session", key, duration));
	response.headers.append("Set-Cookie", cookie("challenge", "", 0));
	return response;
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
		const forbidden = () => new Response(null, { status: 403, headers });
		if (pathname !== "/admin" && !pathname.startsWith("/admin/"))
			return forbidden();
		if (
			method === "POST" &&
			(request.headers.get("Origin") !== origin ||
				request.headers.get("Content-Type") !== "application/json")
		)
			return forbidden();
		if (pathname === "/admin/login" && method === "POST")
			return signIn(request, env);
		const local =
			env.LOCAL_ADMIN === "1" && new URL(origin).hostname === "127.0.0.1";
		const key = value(request, "session");
		const hash = key ? await digest(key) : null;
		if (pathname === "/admin/logout" && method === "POST") {
			if (hash)
				await env.DB.prepare("DELETE FROM sessions WHERE digest=?")
					.bind(hash)
					.run();
			return new Response(null, {
				status: 204,
				headers: { ...headers, "Set-Cookie": cookie("session", "", 0) },
			});
		}
		if (
			!local &&
			!(
				hash &&
				env.OWNER_ID &&
				(await env.DB.prepare(
					"SELECT 1 FROM sessions WHERE digest=? AND owner=? AND expires>?",
				)
					.bind(hash, env.OWNER_ID, Date.now())
					.first())
			)
		) {
			if (
				pathname !== "/admin" ||
				method !== "GET" ||
				!env.CLIENT_ID ||
				!/^[-a-zA-Z0-9.]+$/.test(env.CLIENT_ID)
			)
				return forbidden();
			const nonce = crypto.randomUUID();
			return new Response(
				login.replace("{{client}}", env.CLIENT_ID).replace("{{nonce}}", nonce),
				{
					headers: {
						...headers,
						"Content-Type": "text/html;charset=utf-8",
						"Referrer-Policy": "strict-origin",
						"Set-Cookie": cookie("challenge", nonce, 600),
					},
				},
			);
		}
		if (pathname === "/admin" && method === "GET")
			return new Response(admin, {
				headers: { ...headers, "Content-Type": "text/html;charset=utf-8" },
			});
		if (pathname === "/admin/current" && method === "GET")
			return Response.json(await read(), { headers });
		if (method !== "POST") return forbidden();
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
