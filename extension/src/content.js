// Setzt neben den Kaufen-Button einer Produktseite einen kleinen „Merken“-Knopf.
// Läuft auf allen Seiten, tut aber nichts, solange kein eindeutiger Kaufen-/Bestellen-Button zu sehen ist.
(() => {
	if (window.top !== window || window.__wunschliste) return;
	window.__wunschliste = true;

	// Kaufen, bestellen, in den Warenkorb … in den Sprachen, die vorkommen
	const STRONG = new RegExp([
		"in den (waren|einkaufs)korb", "in den einkaufswagen", "zum warenkorb hinzufügen", "warenkorb hinzufügen", "in die einkaufstasche",
		"jetzt kaufen", "sofort[- ]?kaufen", "direkt kaufen", "^kaufen", "kaufen$", "jetzt bestellen", "^bestellen", "vorbestellen",
		"in die tasche", "zur tasche hinzufügen", "zum einkaufswagen", "in den korb",
		"add to (cart|bag|basket|trolley)", "buy (it )?now", "^buy$", "^purchase$", "pre-?order", "add to shopping",
		"ajouter au panier", "^acheter", "aggiungi al carrello", "^acquista", "añadir (a la cesta|al carrito)", "^comprar",
		"in winkelwagen", "toevoegen aan winkelwagen", "do koszyka", "lägg i varukorgen", "læg i kurv",
	].join("|"), "i");
	// Nur auf Seiten, die sonst klar nach Artikel aussehen (Kleinanzeigen, eBay-Auktionen, Ferienwohnungen …)
	const WEAK = /(nachricht schreiben|preis vorschlagen|preisvorschlag|^anfragen|jetzt anfragen|angebot (machen|abgeben|senden)|kontakt aufnehmen|verkäufer kontaktieren|^bieten|gebot abgeben|reservieren|jetzt buchen|^buchen|^mieten|make offer|place bid|contact seller|request to book|^reserve$)/i;
	const ATTR = /(add[-_ ]?to[-_ ]?(cart|bag|basket)|addtocart|add2cart|buy[-_]?now|buybox|atc[-_]?(btn|button)|add[-_]?item|warenkorb|basket[-_]?button|cart[-_]?button|purchase[-_]?button|bin[-_]?btn)/i;
	const NEVER = /(cookie|consent|newsletter|login|anmelden|registrier|wunschliste|merkzettel|wishlist|merken|teilen|share|vergleich)/i;
	// Ersatz, wenn es (gerade) nichts zu kaufen gibt, z. B. „Derzeit nicht verfügbar“: neben den Merken-/Listen-Knopf des Shops
	const LISTBTN = /^(auf die liste|zur liste hinzufügen|auf die wunschliste|zur wunschliste( hinzufügen)?|auf den merkzettel|merken|add to (wish ?)?list|ajouter à (la|une) liste)$/i;
	const MARKETS = /(^|\.)(amazon|ebay|kleinanzeigen|etsy|vinted|willhaben|ricardo|tutti|galaxus|digitec|otto|zalando|idealo|aliexpress|temu|shein|ikea|mediamarkt|saturn|alternate|mindfactory|cyberport|notebooksbilliger|thomann|decathlon|hm|zara|aboutyou|asos|booking|airbnb|kaufland|lidl|aldi|tchibo|conrad|reichelt|bol|coolblue)\./i;

	let host = null, panelHost = null, anchorEl = null, buttonState = { saved: [] }, lastUrl = location.href, scanTimer = null, started = Date.now();

	const txt = (el) => (el.innerText || el.value || el.getAttribute("aria-label") || el.title || "").replace(/\s+/g, " ").trim().toLowerCase();
	function productSignals() {
		if (document.querySelector('meta[property="product:price:amount"], meta[property="og:price:amount"], [itemprop=price], [itemtype*="schema.org/Product" i], [itemtype*="schema.org/Offer" i]')) return true;
		const og = document.querySelector('meta[property="og:type"]')?.content || "";
		if (/product/i.test(og)) return true;
		for (const s of document.querySelectorAll('script[type="application/ld+json"]')) if (/"@type"\s*:\s*"(Product|ProductGroup|Offer|Vehicle)"/.test(s.textContent)) return true;
		return MARKETS.test(location.hostname);
	}
	function visibleBox(el) {
		// Viele Shops (Amazon) legen ein fast unsichtbares <input> über einen gestalteten Rahmen:
		// dann zählt der Rahmen, nicht das Feld.
		if (Number(getComputedStyle(el).opacity) < 0.1 && el.parentElement) el = el.parentElement;
		const r = el.getBoundingClientRect();
		if (r.width < 40 || r.height < 18 || r.width > 900 || r.height > 140) return null;
		if (el.checkVisibility) { if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null; }
		else { const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) < 0.1) return null; }
		return r;
	}
	function excluded(el) {
		return !!el.closest('header, nav, footer, [role=navigation], [role=banner], [role=contentinfo], [aria-hidden="true"], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [class*="recommend" i], [class*="carousel" i], [class*="related" i], [class*="minicart" i], [class*="mini-cart" i]');
	}
	function findBuyButton() {
		const signals = productSignals();
		const cands = document.querySelectorAll('button, input[type=submit], input[type=button], a[href], [role=button]');
		let best = null, bestScore = 0, strongCount = 0, listBtn = null;
		for (const el of cands) {
			const t = txt(el);
			if (!t || t.length > 48) continue;
			const id = `${el.id} ${el.getAttribute("name") || ""} ${typeof el.className === "string" ? el.className : ""} ${el.getAttribute("data-testid") || ""}`;
			let score = 0;
			if (signals && !listBtn && LISTBTN.test(t) && visibleBox(el) && !excluded(el)) listBtn = el;
			if (STRONG.test(t)) score = 3;
			else if (ATTR.test(id) && /(kauf|bestell|korb|cart|bag|basket|buy|panier|carrello|warenkorb)/i.test(t + " " + id)) score = 2;
			else if (signals && WEAK.test(t)) score = 1;
			if (!score || NEVER.test(t)) continue;
			const r = visibleBox(el);
			if (!r || excluded(el)) continue;
			if (score >= 2) strongCount++;
			const top = r.top + scrollY;
			score += Math.min(r.width * r.height, 40000) / 40000; // größere Buttons zuerst
			score -= Math.min(top, 3000) / 3000; // weiter oben zuerst
			if (score > bestScore) { best = el; bestScore = score; }
		}
		// Viele Kaufen-Buttons ohne Produktdaten = Kategorie- oder Suchseite: dort nichts einfügen.
		if (strongCount > 4 && !signals) return null;
		return best || listBtn;
	}
	// Den äußersten Rahmen nehmen, der nur den Button umschließt (z. B. Amazons span-Hüllen)
	function outerWrapper(btn) {
		let el = btn;
		const r0 = btn.getBoundingClientRect();
		for (let i = 0; i < 4; i++) {
			const p = el.parentElement;
			if (!p || p === document.body) break;
			const r = p.getBoundingClientRect();
			if (Math.abs(r.left - r0.left) > 6 || Math.abs(r.right - r0.right) > 6 || Math.abs(r.top - r0.top) > 6 || Math.abs(r.bottom - r0.bottom) > 6) break;
			el = p;
		}
		return el;
	}

	const BTN_CSS = `
:host { all: initial; }
.wrap { display: flex; margin: 8px 0; }
.knopf {
	font: 500 13px/16px "Instrument Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
	display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 8px;
	border: 1px solid rgba(31, 27, 22, .14); background: #fdfbf7; color: #1f1b16; cursor: pointer;
	transition: background-color .15s cubic-bezier(.22, 1, .36, 1), transform .12s cubic-bezier(.22, 1, .36, 1);
	box-shadow: 0 1px 2px rgba(0, 0, 0, .05); white-space: nowrap; letter-spacing: 0;
}
.knopf:hover { background: #efe9df; }
.knopf:active { transform: scale(.98); }
.knopf:focus-visible { outline: 2px solid #b5442b; outline-offset: 2px; }
.knopf .mark { color: #b5442b; display: flex; }
.knopf.saved .mark { color: #16a34a; }
.knopf .sub { color: #7b7266; font-weight: 400; }
@media (prefers-color-scheme: dark) {
	.knopf { background: #1c1a18; color: #efe9de; border-color: rgba(239, 233, 222, .14); }
	.knopf:hover { background: #262421; }
	.knopf .mark { color: #e0704f; } .knopf.saved .mark { color: #4cc38a; } .knopf .sub { color: #8a847a; }
}
.panel {
	position: fixed; z-index: 2147483647; width: 360px; box-sizing: border-box; max-height: calc(100vh - 24px); overflow: auto;
	background: var(--bg); border: 1px solid var(--line); border-radius: 14px; padding: 16px;
	box-shadow: 0 8px 24px rgba(0, 0, 0, .12), 0 1px 2px rgba(0, 0, 0, .06);
	opacity: 0; transform: translateY(4px); transition: opacity .18s cubic-bezier(.22, 1, .36, 1), transform .18s cubic-bezier(.22, 1, .36, 1);
}
.panel.open { opacity: 1; transform: none; }
.panel .head { padding-right: 32px; }
.close { position: absolute; right: 8px; top: 8px; border: 0; background: none; color: var(--muted); cursor: pointer; padding: 6px; border-radius: 6px; display: flex; }
.close:hover { background: var(--raised); color: var(--text); }
` + WL_CSS;

	function render() {
		if (!host) return;
		const shadow = host.__shadow;
		const s = buttonState.saved;
		const knopf = shadow.querySelector(".knopf");
		knopf.classList.toggle("saved", s.length > 0);
		knopf.innerHTML = s.length
			? `<span class="mark">${wlIcon("circle-check", 16)}</span>Auf der Wunschliste<span class="sub">${wlEsc(s[0].list_name || "")}</span>`
			: `<span class="mark">${wlIcon("tag", 16)}</span>Auf die Wunschliste`;
	}

	function closePanel() {
		const ph = panelHost;
		if (!ph) return;
		panelHost = null;
		ph.__shadow.querySelector(".panel")?.classList.remove("open");
		setTimeout(() => ph.remove(), 180);
		document.removeEventListener("keydown", onKey, true);
		document.removeEventListener("pointerdown", onOutside, true);
	}
	const onKey = (e) => { if (e.key === "Escape") closePanel(); };
	const onOutside = (e) => { const path = e.composedPath(); if (!path.includes(host) && !path.includes(panelHost)) closePanel(); };

	async function openPanel() {
		if (panelHost) return closePanel();
		panelHost = document.createElement("wunschliste-panel");
		const shadow = panelHost.attachShadow({ mode: "closed" });
		panelHost.__shadow = shadow;
		shadow.innerHTML = `<style>${BTN_CSS}</style>`;
		document.documentElement.append(panelHost);
		const panel = document.createElement("div");
		panel.className = "panel wl";
		panel.setAttribute("role", "dialog");
		panel.setAttribute("aria-label", "Auf die Wunschliste");
		const body = document.createElement("div");
		const close = document.createElement("button");
		close.className = "close";
		close.setAttribute("aria-label", "Schließen");
		close.innerHTML = wlIcon("x", 16);
		close.addEventListener("click", closePanel);
		panel.append(close, body);
		shadow.append(panel);
		place(panel);
		requestAnimationFrame(() => panel.classList.add("open"));
		document.addEventListener("keydown", onKey, true);
		document.addEventListener("pointerdown", onOutside, true);
		const page = wunschExtract();
		await wlRenderForm(body, page, {
			loginHint: '<p class="muted">Einmal anmelden: Klick oben in der Symbolleiste auf das Wunschliste-Symbol</p>',
			onSaved: (item, list) => {
				buttonState.saved = [{ ...item, list_name: list?.name }];
				render();
				setTimeout(closePanel, 1800);
			},
		});
		place(panel);
	}
	function place(panel) {
		const r = host.getBoundingClientRect();
		const w = Math.min(360, innerWidth - 24);
		panel.style.width = w + "px";
		const h = panel.offsetHeight || 420;
		let top = r.bottom + 8;
		if (top + h > innerHeight - 12) top = Math.max(12, r.top - h - 8);
		panel.style.top = top + "px";
		panel.style.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + "px";
	}

	function inject(btn) {
		anchorEl = outerWrapper(btn);
		host = document.createElement("wunschliste-knopf");
		const shadow = host.attachShadow({ mode: "closed" });
		host.__shadow = shadow;
		shadow.innerHTML = `<style>${BTN_CSS}</style><div class="wrap"><button class="knopf" type="button"></button></div>`;
		shadow.querySelector(".knopf").addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); openPanel(); });
		// Klicks dürfen nicht im Formular des Shops landen
		host.addEventListener("submit", (e) => e.stopPropagation());
		anchorEl.insertAdjacentElement("afterend", host);
		render();
		// Ist der Artikel schon gespeichert? Gleichzeitig wird der aktuelle Preis gemeldet.
		let page = null;
		try { page = wunschExtract(); } catch {}
		wlRpc({ type: "api", path: "/api/observe", method: "POST", body: { url: page?.url || location.href, price_amount: page?.price_amount, currency: page?.currency, availability: page?.details?.availability } })
			.then((r) => { if (r.ok) { buttonState.saved = r.data; render(); } });
	}

	function remove() {
		closePanel();
		host?.remove();
		host = null;
		anchorEl = null;
		buttonState = { saved: [] };
	}

	function scan() {
		scanTimer = null;
		if (location.href !== lastUrl) { lastUrl = location.href; remove(); started = Date.now(); retries(); }
		if (host && host.isConnected && anchorEl?.isConnected) return;
		if (host) remove();
		const btn = findBuyButton();
		if (btn) inject(btn);
	}
	const schedule = (ms) => { if (!scanTimer) scanTimer = setTimeout(scan, ms); };
	// Feste Nachzügler-Suchen: Shops blenden die Kaufbox oft erst später ein, ohne neue Elemente einzufügen
	const retries = () => [1500, 3000, 6000, 12000, 20000].forEach((ms) => setTimeout(() => schedule(0), ms));

	wlRpc({ type: "state" }).then((st) => {
		if (!st.ok || !st.showButton) return;
		if (st.server && location.origin === new URL(st.server).origin) return;
		schedule(300);
		retries();
		// Shops laden Buttons nach (React, Vue …), schalten Kaufboxen per Klasse sichtbar und wechseln Seiten ohne Neuladen.
		// In der ersten Minute reagiert jede Änderung, danach nur noch, wenn der eigene Knopf herausgeworfen wurde.
		new MutationObserver(() => {
			if (Date.now() - started < 60000 || (host && !host.isConnected) || location.href !== lastUrl) schedule(700);
		}).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden", "disabled", "aria-hidden"] });
		for (const ev of ["load", "pageshow", "popstate", "resize", "focus"]) addEventListener(ev, () => schedule(200));
		addEventListener("scroll", () => schedule(1500), { passive: true });
		document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(100); });
	});
})();
