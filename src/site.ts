import { watchSupport } from "./support";

function required<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	selector: string,
) {
	const node = document.querySelector<HTMLElementTagNameMap[K]>(
		tag + "#" + selector,
	);
	if (!node) throw Error(selector);
	return node;
}
const button = required("button", "thanks");
const offer = required("div", "offer");
const qr = required("img", "offer-qr");
const link = required("a", "offer-link");
watchSupport((item) => {
	button.hidden = !!item;
	offer.hidden = !item;
	if (!item) {
		link.removeAttribute("href");
		qr.removeAttribute("src");
		return;
	}
	qr.src = item.qr;
	link.href = item.url;
	required("p", "offer-description").textContent = item.description;
	required("small", "offer-end").textContent =
		"До " +
		new Date(item.expiresAt).toLocaleString("ru-RU", {
			dateStyle: "short",
			timeStyle: "short",
		});
});
button.onclick = () => {
	const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
	for (let i = 0; i < (reduced ? 1 : 10); i++) {
		const heart = document.createElement("span");
		heart.textContent = "♥";
		heart.setAttribute("aria-hidden", "true");
		heart.style.cssText = `position:absolute;pointer-events:none;left:45%;top:0;color:hsl(${325 + Math.random() * 35} 100% 80%);font-size:${16 + Math.random() * 22}px`;
		button.append(heart);
		heart.animate(
			[
				{ transform: "translateY(-20px)" },
				{
					transform: reduced
						? "translateY(-20px)"
						: `translate(${Math.random() * 200 - 100}px,-${85 + Math.random() * 90}px) rotate(${Math.random() * 80 - 40}deg)`,
					opacity: 0,
				},
			],
			{ duration: 750 + Math.random() * 500, easing: "ease-out" },
		).onfinish = () => heart.remove();
	}
};
