import { onWheel, price, rulesUrl } from "./integration";
import { runSeries } from "./series";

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
    section{font:14px/1.45 system-ui;color:#222038;background:white;width:min(310px,100vw - 68px);
      max-height:calc(100vh - 68px);overflow:auto;border-radius:18px;padding:18px;box-shadow:0 6px 40px #190c3950}
    header,label,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}
    header{font-size:18px;font-weight:700;margin-bottom:16px}
    input,button{font:inherit;border-radius:10px;padding:9px;border:0}
    input{width:85px;border:1px solid #bbb6ca}
    button{cursor:pointer;background:#eeeaf6;color:inherit;font-weight:600}
    button:disabled{opacity:.48;cursor:default}
    footer button:first-child{background:#5629ba;color:white;flex:1}
    header button{padding:2px 9px}
    p{margin:10px 0;color:#57516c;font-size:13px}
    output{display:block;margin-top:12px}
    ol{max-height:28vh;overflow:auto;padding-left:28px;margin:6px 0 0}
    li{padding:4px;overflow-wrap:anywhere}
    a{color:#572cb0}
  `,
	);
	const section = element("section");
	const header = element("header", "Серия вращений");
	const close = element("button", "×");
	close.setAttribute("aria-label", "Закрыть");
	header.append(close);
	const label = element("label", "Число вращений");
	const count = element("input");
	count.type = "number";
	count.min = count.value = "1";
	label.append(count);
	const cost = element("p");
	const terms = element(
		"p",
		"Обычное колесо · интервал от 1 с. Запуск означает согласие с ",
	);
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
	const log = element("ol");
	section.append(header, label, cost, terms, footer, status, log);
	root.append(style, section);
	document.body.append(host);

	let stopping = false;
	function update() {
		const n = count.valueAsNumber;
		const valid =
			Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(n * price);
		cost.textContent = valid
			? `Ожидаемый расход при цене ${price} монет за вращение — ${price * n}. Проверьте цену перед запуском.`
			: "Укажите целое число от 1.";
		start.disabled = count.disabled || !valid;
	}
	count.oninput = update;
	update();
	close.onclick = () => host.remove();
	stop.onclick = () => {
		stopping = true;
		stop.disabled = true;
		status.textContent =
			"Останавливаю. Уже отправленный запрос может завершиться.";
	};
	start.onclick = async (event) => {
		update();
		if (!event.isTrusted || start.disabled) return;
		stopping = false;
		count.disabled = start.disabled = close.disabled = true;
		stop.disabled = false;
		log.replaceChildren();
		try {
			await runSeries(count.valueAsNumber, {
				connected: () => host.isConnected,
				stopped: () => stopping,
				status: (message) => {
					status.textContent = message;
				},
				append: (reward, balance) => {
					log.append(element("li", `${reward} · баланс ${balance}`));
					log.scrollTop = log.scrollHeight;
				},
			});
		} finally {
			count.disabled = close.disabled = false;
			stop.disabled = true;
			update();
		}
	};
}
openPanel();
