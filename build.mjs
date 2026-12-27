import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import qrcode from "qrcode-generator";
import manifest from "./package.json" with { type: "json" };
import { wheelUrl } from "./src/integration.ts";

const { version } = manifest;
const supportUrl = "https://vagroz.github.io/wheel2026/#support";
const qr = qrcode(0, "M");
qr.addData(supportUrl);
qr.make();
const define = {
	__SUPPORT_API__: JSON.stringify(
		process.env.SUPPORT_API || "https://wheel-api.vagroz.ru/v1/support",
	),
	__SUPPORT_URL__: JSON.stringify(supportUrl),
	__SUPPORT_QR__: JSON.stringify(qr.createDataURL(2)),
};
const result = await build({
	entryPoints: ["src/panel.ts"],
	bundle: true,
	format: "iife",
	target: "es2022",
	minify: true,
	charset: "utf8",
	define: { ...define, __VERSION__: JSON.stringify(version) },
	write: false,
});
const url = `javascript:${encodeURIComponent(result.outputFiles[0].text.trim())}`;
const template = await readFile("site/index.html", "utf8");
const html = template
	.replaceAll("{{version}}", version)
	.replace("{{wheelUrl}}", wheelUrl)
	.replace("{{bookmark}}", url);

await rm("dist/site", { recursive: true, force: true });
await mkdir("dist/site", { recursive: true });
for (const file of ["style.css", "wheel.svg", "mark.svg"]) {
	await copyFile(`site/${file}`, `dist/site/${file}`);
}
await writeFile("dist/site/index.html", html);
await writeFile("dist/bookmarklet.txt", url);
await writeFile(
	"dist/install.html",
	html.replace("<head>", '<head><base href="./site/">'),
);

await build({
	entryPoints: ["src/site.ts"],
	bundle: true,
	minify: true,
	define,
	outfile: "dist/site/support.js",
});
