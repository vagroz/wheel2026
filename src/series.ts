import { onWheel, SpinError, spin } from "./integration";

export async function runSeries(
	total: number,
	panel: {
		connected: () => boolean;
		stopped: () => boolean;
		status: (message: string) => void;
		append: (reward: string, balance: string) => void;
	},
) {
	let done = 0;
	let reason = "Готово";
	try {
		while (done < total && !panel.stopped()) {
			if (!onWheel() || !panel.connected()) {
				reason = "Страница изменилась";
				break;
			}
			panel.status(`Запрос ${done + 1} из ${total}…`);
			const before = performance.now();
			const result = await spin();
			done++;
			panel.append(result.reward, result.balance);
			if (done === total || panel.stopped()) break;
			if (!result.canContinue) {
				reason = "Проверьте баланс и условия на странице";
				break;
			}
			const wait = 1000 - (performance.now() - before);
			if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
		}
		if (panel.stopped()) reason = "Остановлено";
	} catch (error) {
		reason =
			error instanceof SpinError
				? error.message
				: "Ошибка запроса. Результат неизвестен. Проверьте баланс";
	}
	panel.status(`${reason}. Подтверждено ${done} из ${total}.`);
}
