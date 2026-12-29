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
	let deadline = 0;
	let refresh = 0;
	let next = 0;
	function schedule() {
		if (document.hidden) return;
		const delay = next - Date.now();
		if (delay > 0) refresh = window.setTimeout(load, delay);
		else load();
	}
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
		next = 0;
		try {
			const response = await fetch(__SUPPORT_API__, {
				credentials: "omit",
				referrerPolicy: "no-referrer",
				cache: "no-store",
				signal: AbortSignal.timeout(15000),
			});
			if (!response.ok) throw Error();
			const item = await response.json();
			if (current !== generation) return;
			if (
				item?.active !== false &&
				!(item?.active === true && validOffer(item))
			)
				throw Error();
			window.clearTimeout(timer);
			deadline = 0;
			const left = item?.expiresAt - item?.now - (Date.now() - start);
			next = Date.now() + 300000;
			if (item.active && left > 0) {
				deadline = start + (item.expiresAt - item.now);
				render(item, false);
				timer = window.setTimeout(
					() => {
						deadline = 0;
						next = 0;
						render(null, false);
						if (!document.hidden) load();
					},
					Math.min(left, 2147483647),
				);
			} else render(null, false);
		} catch {
			if (current !== generation) return;
			next = Date.now() + 30000;
			if (!deadline) render(null, true);
		}
		if (current === generation) schedule();
	}
	function visibility() {
		generation++;
		window.clearTimeout(refresh);
		if (deadline && Date.now() >= deadline) {
			window.clearTimeout(timer);
			deadline = 0;
			next = 0;
			render(null, false);
		}
		schedule();
	}
	document.addEventListener("visibilitychange", visibility);
	load();
	return () => {
		clear();
		document.removeEventListener("visibilitychange", visibility);
	};
}
