declare const __SUPPORT_API__: string;
export interface Offer {
	description: string;
	url: string;
	qr: string;
	expiresAt: number;
	now: number;
}
export function validOffer(value: unknown): value is Offer {
	if (!value || typeof value !== "object") return false;
	const item = value as Offer;
	return (
		typeof item.description === "string" &&
		typeof item.url === "string" &&
		/^https:\/\//i.test(item.url) &&
		typeof item.qr === "string" &&
		item.qr.startsWith("data:image/gif;base64,") &&
		Number.isSafeInteger(item.expiresAt) &&
		Number.isSafeInteger(item.now) &&
		item.expiresAt > item.now
	);
}

export function watchSupport(
	render: (item: Offer | null, failed: boolean) => void,
) {
	let generation = 0;
	let timer = 0;
	let refresh = 0;
	function clear() {
		generation++;
		window.clearTimeout(timer);
		window.clearTimeout(refresh);
	}
	async function load() {
		generation++;
		window.clearTimeout(refresh);
		const current = generation;
		const start = Date.now();
		try {
			const response = await fetch(__SUPPORT_API__, {
				credentials: "omit",
				referrerPolicy: "no-referrer",
				cache: "no-store",
				signal: AbortSignal.timeout(3500),
			});
			if (!response.ok) throw Error();
			const item = await response.json();
			if (current !== generation) return;
			window.clearTimeout(timer);
			const left = item?.expiresAt - item?.now - (Date.now() - start);
			if (item?.active === true && validOffer(item) && left > 0) {
				render(item, false);
				timer = window.setTimeout(
					() => {
						render(null, false);
						load();
					},
					Math.min(left, 2147483647),
				);
			} else render(null, false);
		} catch {
			if (current === generation) {
				window.clearTimeout(timer);
				render(null, true);
			}
		}
		if (current === generation) refresh = window.setTimeout(load, 60000);
	}
	function visibility() {
		clear();
		render(null, false);
		if (!document.hidden) load();
	}
	document.addEventListener("visibilitychange", visibility);
	load();
	return () => {
		clear();
		document.removeEventListener("visibilitychange", visibility);
	};
}
