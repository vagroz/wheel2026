import { onWheel, SpinError, spin } from "./integration";

function wait(ms: number, signal: AbortSignal) {
	return new Promise<void>((resolve) => {
		function finish() {
			clearTimeout(timer);
			signal.removeEventListener("abort", finish);
			resolve();
		}
		const timer = setTimeout(finish, Math.ceil(ms));
		signal.addEventListener("abort", finish);
	});
}

export async function runSeries(
	total: number,
	panel: {
		connected: () => boolean;
		signal: AbortSignal;
		status: (message: string, details?: string) => void;
		progress: (done: number, total: number) => void;
		append: (reward: string, balance: number | null) => void;
	},
) {
	let done = 0;
	let rateLimits = 0;
	let retried500 = false;
	panel.progress(0, total);
	try {
		while (done < total && !panel.signal.aborted) {
			if (!onWheel() || !panel.connected()) {
				panel.status("Страница изменилась.");
				break;
			}

			const before = performance.now();
			let result: Awaited<ReturnType<typeof spin>>;
			try {
				result = await spin();
			} catch (error) {
				if (!(error instanceof SpinError) || panel.signal.aborted) throw error;
				let delay: number;
				let message: string;
				if (error.status === 429 && rateLimits < 3) {
					delay = ++rateLimits * 5000;
					message = "Слишком много запросов. Продолжим";
				} else if (error.status === 500 && !retried500) {
					retried500 = true;
					delay = 5000;
					message = "Ошибка сервера (500). Повторим";
				} else throw error;
				const end = performance.now() + Math.max(delay, error.retryAfter);
				let remaining = end - performance.now();
				while (remaining > 0 && !panel.signal.aborted) {
					const seconds = Math.ceil(remaining / 1000);
					panel.status(`${message} через ${seconds} с`);
					await wait(remaining - (seconds - 1) * 1000, panel.signal);
					remaining = end - performance.now();
				}
				panel.status("");
				continue;
			}
			rateLimits = 0;
			retried500 = false;
			done++;
			panel.progress(done, total);
			panel.append(result.reward, result.balance);
			if (done === total || panel.signal.aborted) break;
			if (result.reason) {
				panel.status(result.reason, result.details);
				break;
			}
			const interval = 1500 - (performance.now() - before);
			if (interval > 0) await wait(interval, panel.signal);
		}
		if (panel.signal.aborted && done < total) panel.status("Остановлено.");
	} catch (error) {
		if (error instanceof SpinError) panel.status(error.message, error.details);
		else
			panel.status("Ошибка запроса. Результат неизвестен. Проверьте баланс.");
	}
}
