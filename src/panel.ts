import { onWheel, price, readPageBalance, rulesUrl } from "./integration";
import { runSeries } from "./series";

declare const __VERSION__: string;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
	const node = document.createElement(tag);
	node.textContent = text;
	return node;
}

function openPanel() {
	if (!onWheel()) {
		alert("Откройте страницу колеса и снова нажмите закладку Wheel2026.");
		return;
	}
	const id = "wheel-series-panel";
	if (document.getElementById(id)) return;
	const host = element("div");
	host.id = id;
	host.style.cssText =
		"all:initial;position:fixed;right:16px;top:16px;z-index:2147483647";
	const root = host.attachShadow({ mode: "closed" });
	const style = element(
		"style",
		`
    section{display:flex;flex-direction:column;font:14px/1.45 system-ui;color:#222038;background:white;width:min(310px,100vw - 68px);
      max-height:calc(100vh - 68px);overflow:auto;border-radius:18px;padding:18px;box-shadow:0 6px 40px #190c3950}
    section>*{flex:none}
    header,label,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}
    header{font-size:18px;font-weight:700;margin-bottom:16px}
    small{margin-right:auto;font-size:12px;color:#625b78;font-weight:400}
    input,button{font:inherit;border-radius:10px;padding:9px;border:0}
    input{width:85px;border:1px solid #bbb6ca}
    button{cursor:pointer;background:#eeeaf6;color:inherit;font-weight:600}
    button:disabled{opacity:.48;cursor:default}
    footer button:first-child{background:#5629ba;color:white;flex:1}
    header button{padding:2px 9px}
    p{margin:8px 0;color:#57516c;font-size:12px;line-height:1.35}
    .balance{text-align:center;background:#f2edff;color:#49209e;padding:10px;border-radius:14px;margin-bottom:14px;font-size:13px}
    strong{display:block;font:700 30px/1.2 system-ui;font-variant-numeric:tabular-nums}
    output:not(:empty){display:block;text-align:center;margin-top:12px;font-weight:700;font-size:18px}
    .notice:not(:empty){padding:10px;background:#fff3dc;color:#663e08;border-radius:10px;margin-top:10px}
    summary{cursor:pointer;margin-top:6px;font-weight:600}
    pre{font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:0}
    .results{flex:0 1 auto;min-height:90px;overflow:auto;margin-top:10px}
    table{width:100%;border-spacing:0;font:inherit;color:inherit}
    th,td{text-align:left;padding:5px 0;vertical-align:top;overflow-wrap:anywhere}
    th{font-size:12px;color:#625b78;background:white;position:sticky;top:0}
    th:last-child,td:last-child{width:44px;text-align:right;font-weight:700}
    .bar{margin-top:5px;height:5px;background:#eeeaf6;border-radius:4px}
    .bar div{height:100%;background:#7951db;border-radius:inherit}
    a{color:#572cb0}
  `,
	);
	const section = element("section");
	const header = element("header", "Серия вращений");
	const close = element("button", "×");
	close.setAttribute("aria-label", "Закрыть");
	header.append(element("small", `v${__VERSION__}`), close);
	const balanceBox = element("div", "Баланс монет");
	balanceBox.className = "balance";
	let currentBalance = readPageBalance();
	const balance = element(
		"strong",
		currentBalance?.toLocaleString("ru-RU") ?? "—",
	);
	balanceBox.append(balance);
	const label = element("label", "Число вращений");
	const count = element("input");
	count.type = "number";
	count.min = count.value = "1";
	label.append(count);
	const limitMessage = element("p");
	limitMessage.setAttribute("aria-live", "polite");
	const terms = element("p", "Запуск означает согласие с ");
	const rules = element("a", "условиями акции");
	rules.href = rulesUrl;
	rules.target = "_blank";
	rules.rel = "noopener";
	terms.append(rules, " и правилами на странице.");
	const footer = element("footer");
	const start = element("button", "Запустить");
	const stop = element("button", "Стоп");
	stop.disabled = true;
	footer.append(start, stop);
	const status = element("output");
	const notice = element("div");
	notice.setAttribute("role", "status");
	const results = element("div");
	results.className = "results";
	const table = element("table");
	const headings = table.createTHead().insertRow();
	headings.append(element("th", "Призы"), element("th", "Кол."));
	const rows = table.createTBody();
	results.append(table);
	results.hidden = true;
	const prizes = new Map<string, number>();
	function addPrize(name: string) {
		prizes.set(name, (prizes.get(name) ?? 0) + 1);
		const max = Math.max(...prizes.values());
		rows.replaceChildren();
		for (const [title, amount] of [...prizes].reverse()) {
			const row = rows.insertRow();
			const cell = row.insertCell();
			const track = element("div");
			track.className = "bar";
			const bar = element("div");
			bar.style.width = `${(100 * amount) / max}%`;
			track.append(bar);
			cell.append(title, track);
			row.insertCell().textContent = String(amount);
		}
		results.hidden = false;
	}
	section.append(
		header,
		balanceBox,
		label,
		limitMessage,
		terms,
		footer,
		status,
		notice,
		results,
	);
	root.append(style, section);
	document.body.append(host);

	let stopping = false;
	function update() {
		const n = count.valueAsNumber;
		const valid =
			Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(n * price);
		const max =
			currentBalance === null
				? null
				: Math.max(0, Math.floor(currentBalance / price));
		count.max = max === null ? "" : String(max);
		const allowed = valid && max !== null && n <= max;
		limitMessage.textContent =
			currentBalance === null
				? "Не удалось определить баланс. Обновите страницу."
				: max === 0
					? "Недостаточно монет для вращения."
					: !valid
						? "Укажите целое число от 1."
						: max !== null && n > max
							? `Доступно вращений: ${max}.`
							: "";
		limitMessage.hidden = !limitMessage.textContent;
		start.disabled = count.disabled || !allowed;
	}
	count.oninput = update;
	update();
	close.onclick = () => host.remove();
	stop.onclick = () => {
		stopping = true;
		stop.disabled = true;
		stop.textContent = "Остановка…";
	};
	start.onclick = async (event) => {
		update();
		if (!event.isTrusted || start.disabled) return;
		stopping = false;
		count.disabled = start.disabled = close.disabled = true;
		stop.disabled = false;
		prizes.clear();
		results.hidden = true;
		rows.replaceChildren();
		notice.replaceChildren();
		try {
			await runSeries(count.valueAsNumber, {
				connected: () => host.isConnected,
				stopped: () => stopping,
				progress: (done, total) => {
					status.textContent = `${done} из ${total}`;
				},
				status: (message, details) => {
					const box = element("div", message);
					box.className = "notice";
					if (details) {
						const disclosure = element("details");
						disclosure.append(
							element("summary", "Диагностика"),
							element("pre", details),
						);
						box.append(disclosure);
					}
					notice.replaceChildren(box);
				},
				append: (reward, coins) => {
					currentBalance = coins;
					balance.textContent = coins?.toLocaleString("ru-RU") ?? "—";
					update();
					addPrize(reward);
				},
			});
		} finally {
			stop.textContent = "Стоп";
			count.disabled = close.disabled = false;
			stop.disabled = true;
			update();
		}
	};
}
openPanel();
