export const wheelUrl = "https://market.yandex.ru/kolesoprizov";
export const rulesUrl =
	"https://promo-rules.s3.yandex.net/koleso-prizov-rules.pdf";
const endpoint =
	"/api/web/market.front.mfPromoLoyalty.MfPromoLoyalty/resolveFortuneWheelSpin";
export const wheelId = "default_wheel";
export const price = 10;

export function readPageBalance(): number | null {
	const matches = document.querySelectorAll(
		'[data-zone-name="wheelCoinsPocket"] > span.ds-text_weight_bold',
	);
	if (matches.length !== 1) return null;
	const text = matches[0].textContent?.trim();
	if (!text || !/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(text))
		return null;
	const coins = Number(text.replace(/\s/g, ""));
	return Number.isSafeInteger(coins) ? coins : null;
}

export function onWheel() {
	const url = location.origin + location.pathname;
	return url === wheelUrl || url === `${wheelUrl}/`;
}

export class SpinError extends Error {
	readonly details?: string;
	readonly status?: number;
	readonly retryAfter: number;
	constructor(message: string, details?: string, response?: Response) {
		super(message);
		this.details = details;
		this.status = response?.status;
		const value = response?.headers.get("Retry-After");
		const delay = !value
			? 0
			: /^\d+$/.test(value)
				? Number(value) * 1000
				: Date.parse(value) - Date.now();
		this.retryAfter = Number.isSafeInteger(delay) ? delay : 0;
	}
}

function describe(value: unknown) {
	if (value === undefined) return "нет поля";
	if (value === null) return "null";
	if (typeof value === "boolean" || Number.isFinite(value))
		return String(value);
	return "неверный тип";
}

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
			undefined,
			response,
		);
	const result = (await response.json())?.result;
	const answer = result?.spinResponse;
	const enabled = answer?.enable_to_spin;
	const refresh = answer?.need_refresh;
	const cost = result?.wheelResponse?.spin_cost;
	const coins = answer?.coins;
	const id = result?.wheelId;
	const details = [
		`enable_to_spin: ${describe(enabled)}`,
		`need_refresh: ${describe(refresh)}`,
		`wheelId: ${typeof id === "string" ? (id === wheelId ? wheelId : "другое колесо") : describe(id)}`,
		`spin_cost: ${describe(cost)}`,
		`coins: ${describe(coins)}`,
	].join("\n");
	if (answer?.type !== "success")
		throw new SpinError(
			"Сервер не подтвердил вращение. Проверьте баланс.",
			details,
		);
	const reasons: string[] = [];
	if (refresh !== undefined && refresh !== false)
		reasons.push(
			refresh === true
				? "Обновите страницу."
				: "Не удалось проверить, нужно ли обновить страницу.",
		);
	if (enabled !== true)
		reasons.push(
			enabled === false
				? "Сервер запретил следующее вращение."
				: "Нет подтверждения, что можно продолжать.",
		);
	if (id !== wheelId)
		reasons.push(
			typeof id === "string"
				? "Сменилось колесо."
				: "Не удалось определить колесо.",
		);
	if (cost !== price)
		reasons.push(
			Number.isFinite(cost)
				? `Цена изменилась с ${price} на ${cost}.`
				: "Не удалось проверить цену.",
		);
	if (!Number.isFinite(coins)) reasons.push("Не удалось проверить баланс.");
	else if (coins < price) reasons.push("Недостаточно монет.");
	const reward = answer.reward?.title || answer.reward?.id;
	return {
		reward:
			typeof reward === "string" || typeof reward === "number"
				? String(reward)
				: "Без названия",
		balance: Number.isFinite(coins) ? (coins as number) : null,
		reason: reasons.join(" "),
		details,
	};
}
