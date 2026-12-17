(() => {
  const onWheel = () => location.origin === "https://market.yandex.ru" &&
    /^\/kolesoprizov\/?$/.test(location.pathname);
  if (!onWheel() || document.getElementById("wheel-series-panel")) return;
  const host = document.createElement("div");
  host.id = "wheel-series-panel";
  host.style.cssText = "all:initial;position:fixed;right:16px;top:16px;z-index:2147483647";
  const root = host.attachShadow({mode: "closed"});
  root.innerHTML = `
    <style>
      section{font:14px/1.45 system-ui;color:#222038;background:white;width:min(310px,85vw);
        border-radius:18px;padding:18px;box-shadow:0 6px 40px #190c3950}
      header,label,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}
      header{font-size:18px;font-weight:700;margin-bottom:16px}
      input,button{font:inherit;border-radius:10px;padding:9px;border:0}
      input{width:85px;border:1px solid #bbb6ca}
      button{cursor:pointer;background:#eeeaf6;color:inherit;font-weight:600}
      button:disabled{opacity:.48;cursor:default}
      #start{background:#5629ba;color:white;flex:1}
      #close{padding:2px 9px}
      p{margin:10px 0;color:#57516c;font-size:13px}
      output{display:block;margin-top:12px}
      ol{max-height:28vh;overflow:auto;padding-left:28px;margin:6px 0 0}
      li{padding:4px;overflow-wrap:anywhere}
      a{color:#572cb0}
    </style>
    <section>
      <header><span>Серия вращений <small>v1.0.3</small></span><button id="close" aria-label="Закрыть">×</button></header>
      <label>Число вращений<input id="count" type="number" min="1" step="1" value="1" required></label>
      <p id="cost"></p>
      <p>Обычное колесо · интервал от 1 с. Запуск означает согласие с
        <a target="_blank" rel="noopener" href="https://promo-rules.s3.yandex.net/koleso-prizov-rules.pdf">условиями акции</a>
        и правилами на странице.</p>
      <footer><button id="start">Запустить</button><button id="stop" disabled>Стоп</button></footer>
      <output aria-live="polite"></output><ol></ol>
    </section>`;
  document.body.append(host);
  const el = selector => root.querySelector(selector);
  const count = el("#count"), start = el("#start"), stop = el("#stop");
  const status = el("output"), log = el("ol");
  let running = false, stopping = false;
  function update() {
    const n = count.valueAsNumber;
    const valid = Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(n * 10);
    el("#cost").textContent = valid ? `Расход при цене 10 монеток — ${10*n}.` : "Укажите целое число от 1.";
    start.disabled = running || !valid;
  }
  count.oninput = update;
  update();
  el("#close").onclick = () => { if (!running) host.remove(); };
  stop.onclick = () => {
    stopping = true;
    stop.disabled = true;
    status.textContent = "Останавливаю. Уже отправленный запрос может завершиться.";
  };
  const endpoint = "/api/web/market.front.mfPromoLoyalty.MfPromoLoyalty/resolveFortuneWheelSpin";
  start.onclick = async event => {
    update();
    if (!event.isTrusted || start.disabled || running) return;
    const total = count.valueAsNumber;
    running = true;
    stopping = false;
    count.disabled = start.disabled = el("#close").disabled = true;
    stop.disabled = false;
    log.replaceChildren();
    let done = 0, reason = "Готово";
    try {
      while (done < total && !stopping) {
        if (!onWheel() || !host.isConnected) { reason = "Страница изменилась"; break; }
        status.textContent = `Запрос ${done+1} из ${total}…`;
        const before = performance.now();
        const sk = window.state?.user?.sk;
        if (typeof sk !== "string" || !sk) throw new Error("Нет ключа страницы");
        const response = await fetch(endpoint, {
          method: "POST", credentials: "same-origin", redirect: "error",
          signal: AbortSignal.timeout(20000),
          headers: {"Content-Type":"application/json","X-Requested-With":"XMLHttpRequest", "Sk": sk,
            "X-Market-Apphost-Target":"PROMOLOYALTY",
            "X-Market-Core-Service":"mf-promoloyalty-desktop",
            "X-Market-Page-Id":"market:fortune-wheel"},
          body: JSON.stringify({path:location.pathname+location.search,params:{wheelId:"default_wheel"}})
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const result = (await response.json())?.result;
        const spin = result?.spinResponse;
        if (spin?.type !== "success") { reason = "Сервер не подтвердил вращение"; break; }
        done++;
        const row = document.createElement("li");
        row.textContent = (spin.reward?.title || spin.reward?.id || "Вращение подтверждено") +
          " · баланс " + (spin.coins ?? "неизвестен");
        log.append(row);
        log.scrollTop = log.scrollHeight;
        if (done === total || stopping) break;
        if (spin.enable_to_spin !== true || spin.need_refresh !== false ||
            result.wheelId !== "default_wheel" || result.wheelResponse?.spin_cost !== 10 ||
            !Number.isFinite(spin.coins) || spin.coins < 10) {
          reason = "Проверьте баланс и условия на странице";
          break;
        }
        const wait = 1000 - (performance.now() - before);
        if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      }
      if (stopping) reason = "Остановлено";
    } catch (error) {
      const code = /^HTTP \d{3}$/.test(error.message) ? error.message : "Ошибка запроса";
      reason = code + ". Результат последнего запроса не подтверждён. Проверьте баланс";
    } finally {
      status.textContent = `${reason}. Подтверждено ${done} из ${total}.`;
      running = count.disabled = el("#close").disabled = false;
      stop.disabled = true;
      update();
    }
  };
})();
