export const wheelUrl = "https://market.yandex.ru/kolesoprizov";
export const rulesUrl =
	"https://promo-rules.s3.yandex.net/koleso-prizov-rules.pdf";
const endpoint =
	"/api/web/market.front.mfPromoLoyalty.MfPromoLoyalty/resolveFortuneWheelSpin";
export const wheelId = "default_wheel";
export const price = 10;

export function onWheel() {
	const url = location.origin + location.pathname;
	return url === wheelUrl || url === `${wheelUrl}/`;
}

export class SpinError extends Error {}

export async function spin() {
	const sk = (window as Window & { state?: { user?: { sk?: unknown } } }).state
		?.user?.sk;
	if (typeof sk !== "string" || !sk)
		throw new SpinError("Нет ключа страницы. Обновите страницу");
	const response = await fetch(endpoint, {
		method: "POST",
		credentials: "same-origin",
		redirect: "error",
		signal: AbortSignal.timeout(20000),
		headers: {
			"Content-Type": "application/json",
			"X-Requested-With": "XMLHttpRequest",
			Sk: sk,
			"X-Market-Apphost-Target": "PROMOLOYALTY",
			"X-Market-Core-Service": "mf-promoloyalty-desktop",
			"X-Market-Page-Id": "market:fortune-wheel",
		},
		body: JSON.stringify({
			path: location.pathname + location.search,
			params: { wheelId },
		}),
	});
	if (!response.ok)
		throw new SpinError(
			`HTTP ${response.status}. Результат неизвестен. Проверьте баланс`,
		);
	const result = (await response.json())?.result;
	const answer = result?.spinResponse;
	if (answer?.type !== "success")
		throw new SpinError("Сервер не подтвердил вращение. Проверьте баланс");
	const coins = answer.coins;
	const reward = answer.reward?.title || answer.reward?.id;
	return {
		reward:
			typeof reward === "string" || typeof reward === "number"
				? String(reward)
				: "Вращение подтверждено",
		balance: Number.isFinite(coins) ? String(coins) : "неизвестен",
		canContinue:
			answer.enable_to_spin === true &&
			answer.need_refresh === false &&
			result.wheelId === wheelId &&
			result.wheelResponse?.spin_cost === price &&
			Number.isFinite(coins) &&
			coins >= price,
	};
}
