import { mkdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { wheelUrl } from "./src/integration.ts";

const result = await build({
	entryPoints: ["src/panel.ts"],
	bundle: true,
	format: "iife",
	target: "es2022",
	minify: true,
	charset: "utf8",
	write: false,
});
const url = `javascript:${encodeURIComponent(result.outputFiles[0].text.trim())}`;
await mkdir("dist", { recursive: true });
await writeFile("dist/bookmarklet.txt", url);
await writeFile(
	"dist/install.html",
	`<!doctype html>
<html lang="ru"><meta charset="utf-8">
<title>Установка Wheel2026</title>
<style>
body{font:18px/1.6 system-ui;max-width:34em;margin:10vh auto;padding:1em;color:#222038}
a{color:#5629ba} #bookmark{display:inline-block;background:#5629ba;color:white;padding:.6em 1.2em;border-radius:12px;text-decoration:none;cursor:grab}
</style>
<h1>Установка Wheel2026</h1>
<p>Перетащите кнопку на панель закладок. Если панель скрыта, нажмите Ctrl+Shift+B.</p>
<a id="bookmark" href="${url}">Wheel2026</a>
<p>Откройте <a href="${wheelUrl}">страницу колеса</a> и нажмите сохранённую закладку. Она откроет панель без вращения.</p>
<p>Установите число вращений и проверьте цену на странице. Кнопка «Запустить» расходует монеты.</p>
</html>`,
);
