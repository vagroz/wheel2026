import { onWheel, SpinError, spin } from "./integration";

export async function runSeries(
	total: number,
	panel: {
		connected: () => boolean;
		stopped: () => boolean;
		status: (message: string, details?: string) => void;
		progress: (done: number, total: number) => void;
		append: (reward: string, balance: number | null) => void;
	},
) {
	let done = 0;
	panel.progress(0, total);
	try {
		while (done < total && !panel.stopped()) {
			if (!onWheel() || !panel.connected()) {
				panel.status("Страница изменилась.");
				break;
			}

			const before = performance.now();
			const result = await spin();
			done++;
			panel.progress(done, total);
			panel.append(result.reward, result.balance);
			if (done === total || panel.stopped()) break;
			if (result.reason) {
				panel.status(result.reason, result.details);
				break;
			}
			const wait = 1000 - (performance.now() - before);
			if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
		}
		if (panel.stopped() && done < total) panel.status("Остановлено.");
	} catch (error) {
		if (error instanceof SpinError) panel.status(error.message, error.details);
		else
			panel.status("Ошибка запроса. Результат неизвестен. Проверьте баланс.");
	}
}
