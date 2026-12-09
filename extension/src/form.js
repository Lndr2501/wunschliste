// Gemeinsames Merken-Formular für das Popup und das Panel neben Kaufen-Buttons.
// Spricht nur über den Hintergrund mit dem Server (Token bleibt dort).
var WL_PRIO = { 1: "Irgendwann", 2: "Gern", 3: "Unbedingt" };
var WL_DOTS = { clay: "#b5654a", amber: "#b8862e", moss: "#6b8a4e", teal: "#3f8a87", slate: "#66768a", plum: "#8a5a7a" };

var WL_CSS = `
.wl {
	--bg: #f7f4ee; --card: #fdfbf7; --raised: #efe9df; --line: rgba(31, 27, 22, .1);
	--text: #1f1b16; --text-2: #5e554a; --muted: #7b7266;
	--accent: #b5442b; --on-accent: #fff; --good: #16a34a; --bad: #dc2626;
	--ease: cubic-bezier(.22, 1, .36, 1);
	font: 400 14px/20px "Instrument Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
	color: var(--text); letter-spacing: 0; text-align: left;
	-webkit-font-smoothing: antialiased;
}
@media (prefers-color-scheme: dark) {
	.wl { --bg: #161513; --card: #1c1a18; --raised: #262421; --line: rgba(239, 233, 222, .1); --text: #efe9de; --text-2: #aaa398; --muted: #8a847a; --accent: #e0704f; --on-accent: #161513; --good: #4cc38a; --bad: #e5484d; }
}
.wl *, .wl *::before, .wl *::after { box-sizing: border-box; }
.wl .i { display: block; flex: none; }
.wl .stack { display: flex; flex-direction: column; gap: 12px; }
.wl .head { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 15px; }
.wl .head .mark { color: var(--accent); }
.wl .head a { margin-left: auto; font-weight: 400; font-size: 13px; color: var(--text-2); text-decoration: none; display: inline-flex; gap: 4px; align-items: center; }
.wl .head a:hover { color: var(--text); }
.wl .note-box { border: 1px solid var(--line); background: var(--raised); border-radius: 8px; padding: 8px 12px; font-size: 13px; color: var(--text-2); display: flex; gap: 8px; align-items: flex-start; }
.wl .note-box .i { margin-top: 2px; color: var(--good); }
.wl .prev { display: flex; gap: 12px; }
.wl .tile { width: 80px; height: 80px; flex: none; border-radius: 10px; background: #fff; border: 1px solid var(--line); display: grid; place-items: center; overflow: hidden; color: var(--muted); }
.wl .tile img { width: 100%; height: 100%; object-fit: contain; }
.wl .tile-pick { display: flex; gap: 4px; margin-top: 4px; }
.wl .tile-pick button { width: 20px; height: 20px; border-radius: 4px; border: 1px solid var(--line); padding: 0; overflow: hidden; background: #fff; cursor: pointer; }
.wl .tile-pick button.on { outline: 2px solid var(--accent); outline-offset: 1px; }
.wl .tile-pick img { width: 100%; height: 100%; object-fit: cover; display: block; }
.wl textarea, .wl input, .wl select {
	font: inherit; color: var(--text); width: 100%; padding: 8px 12px; border: 1px solid var(--line); border-radius: 8px;
	background: var(--card); outline: none; transition: border-color .15s var(--ease); margin: 0;
}
.wl textarea:focus, .wl input:focus, .wl select:focus { border-color: var(--accent); }
.wl textarea.title { resize: none; height: 80px; font-weight: 500; }
.wl textarea.note { resize: vertical; min-height: 56px; }
.wl .meta { font-size: 12px; line-height: 16px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 4px 12px; }
.wl .meta span { display: inline-flex; gap: 4px; align-items: center; }
.wl .row { display: flex; gap: 8px; }
.wl .row > * { flex: 1; min-width: 0; }
.wl label.f { display: flex; flex-direction: column; gap: 4px; font-size: 12px; line-height: 16px; color: var(--text-2); }
.wl .seg { display: flex; background: var(--raised); border-radius: 8px; padding: 2px; gap: 2px; }
.wl .seg button { flex: 1; border: 0; background: none; border-radius: 6px; padding: 6px 4px; font: inherit; font-size: 13px; color: var(--text-2); cursor: pointer; transition: background-color .15s var(--ease), color .15s var(--ease); }
.wl .seg button.on { background: var(--card); color: var(--text); box-shadow: 0 1px 2px rgba(0, 0, 0, .06); }
.wl .btn { font: inherit; font-weight: 500; border: 1px solid var(--line); background: var(--card); color: var(--text); border-radius: 8px; height: 36px; padding: 0 16px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; transition: background-color .15s var(--ease), transform .12s var(--ease); }
.wl .btn:hover { background: var(--raised); }
.wl .btn:active { transform: scale(.98); }
.wl .btn.primary { background: var(--accent); border-color: transparent; color: var(--on-accent); }
.wl .btn.primary:hover { filter: brightness(1.05); }
.wl .btn[disabled] { opacity: .6; pointer-events: none; }
.wl .err { color: var(--bad); font-size: 13px; }
.wl .done { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px 0 8px; text-align: center; }
.wl .done .i { color: var(--good); }
.wl .muted { color: var(--muted); font-size: 13px; }
.wl .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
.wl .tagp { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.wl .spin { width: 16px; height: 16px; border: 1.5px solid var(--muted); border-right-color: transparent; border-radius: 50%; animation: wlspin .7s linear infinite; }
@keyframes wlspin { to { transform: rotate(360deg); } }
`;

function wlEsc(s) {
	return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function wlDate(ts) {
	return ts ? new Date(ts).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
}
function wlRpc(msg) {
	return new Promise((resolve) => {
		try {
			chrome.runtime.sendMessage(msg, (r) => {
				if (chrome.runtime.lastError) resolve({ ok: false, error: "Erweiterung neu laden" });
				else resolve(r || { ok: false, error: "Keine Antwort" });
			});
		} catch { resolve({ ok: false, error: "Erweiterung wurde aktualisiert, Seite neu laden" }); }
	});
}

/** Rendert das Formular in `root` (Element mit Klasse .wl). page = Ergebnis von wunschExtract(). */
async function wlRenderForm(root, page, opts) {
	opts = opts || {};
	const st = await wlRpc({ type: "state" });
	const server = st.server || "";
	const head = `<div class="head"><span class="mark">${wlIcon("tag", 18)}</span>Wunschliste${server ? `<a href="${wlEsc(server)}" target="_blank" rel="noopener">Öffnen ${wlIcon("external-link", 14)}</a>` : ""}</div>`;
	if (!st.token) {
		root.innerHTML = `<div class="stack">${head}${opts.loginHint || '<p class="muted">Klick einmal oben in der Symbolleiste auf das Wunschliste-Symbol und melde dich an</p>'}</div>`;
		return;
	}
	root.innerHTML = `<div class="stack">${head}<div class="done"><span class="spin"></span></div></div>`;
	const [lists, existing] = await Promise.all([
		wlRpc({ type: "api", path: "/api/lists" }),
		wlRpc({ type: "api", path: "/api/observe", method: "POST", body: { url: page.url, price_amount: page.price_amount, currency: page.currency, availability: page.details?.availability } }),
	]);
	if (!lists.ok) {
		root.innerHTML = `<div class="stack">${head}<p class="err">${wlEsc(lists.login ? "Bitte neu anmelden: Symbol in der Symbolleiste" : lists.error === "Failed to fetch" ? "Server nicht erreichbar, bist du im Heimnetz?" : lists.error)}</p></div>`;
		return;
	}
	const saved = existing.ok ? existing.data : [];
	const sel = lists.data.some((l) => l.id === st.lastList) ? st.lastList : lists.data[0]?.id;
	const d = page.details || {};
	const metaBits = [
		page.shop && `<span>${wlIcon("store", 12)}${wlEsc(page.shop)}</span>`,
		d.condition && `<span>${wlEsc(d.condition)}</span>`,
		d.availability && `<span>${wlEsc(d.availability)}</span>`,
		d.location && `<span>${wlEsc(d.location)}</span>`,
		d.negotiable && `<span>${wlEsc(d.negotiable)}</span>`,
	].filter(Boolean).join("");
	const imgs = page.images || (page.image ? [page.image] : []);
	let image = imgs[0] || null;

	root.innerHTML = `<div class="stack">
		${head}
		${saved.length ? `<div class="note-box">${wlIcon("circle-check", 16)}<span>Schon gemerkt in ${saved.map((s) => `<b>${wlEsc(s.list_name)}</b>`).join(", ")}, seit ${wlDate(saved[0].created_at)}${saved[0].price_first_amount != null && saved[0].price_amount != null && saved[0].price_first_amount !== saved[0].price_amount ? `. Preis damals ${wlEsc(new Intl.NumberFormat("de-DE", { style: "currency", currency: saved[0].currency || "EUR" }).format(saved[0].price_first_amount))}` : ""}</span></div>` : ""}
		<div class="prev">
			<div><div class="tile" data-tile>${image ? `<img src="${wlEsc(image)}" referrerpolicy="no-referrer" alt="">` : wlIcon("package", 24)}</div>
			${imgs.length > 1 ? `<div class="tile-pick">${imgs.slice(0, 3).map((u, i) => `<button type="button" data-img="${i}" class="${i === 0 ? "on" : ""}" title="Bild ${i + 1}"><img src="${wlEsc(u)}" referrerpolicy="no-referrer" alt=""></button>`).join("")}</div>` : ""}</div>
			<textarea class="title" data-f="title" aria-label="Titel">${wlEsc(page.title)}</textarea>
		</div>
		${metaBits ? `<div class="meta">${metaBits}</div>` : ""}
		<div class="row">
			<label class="f">Liste<select data-f="list">${lists.data.map((l) => `<option value="${l.id}" ${l.id === sel ? "selected" : ""}>${wlEsc(l.name)}</option>`).join("")}</select></label>
			<label class="f">Preis<input data-f="price" value="${wlEsc(page.price || "")}" placeholder="49,90 €"></label>
		</div>
		<div class="seg" data-f="prio" data-p="2" role="radiogroup" aria-label="Wichtigkeit">${[1, 2, 3].map((n) => `<button type="button" data-p="${n}" class="${n === 2 ? "on" : ""}">${WL_PRIO[n]}</button>`).join("")}</div>
		<textarea class="note" data-f="note" placeholder="Wofür? Größe, Farbe …" aria-label="Notiz"></textarea>
		<button class="btn primary" data-f="save">${wlIcon("tag", 16)}${saved.length ? "Nochmal merken" : "Merken"}</button>
		<div class="err" data-f="err" hidden></div>
	</div>`;

	const $ = (k) => root.querySelector(`[data-f="${k}"]`);
	root.querySelectorAll("[data-img]").forEach((b) => b.addEventListener("click", () => {
		image = imgs[Number(b.dataset.img)];
		root.querySelector("[data-tile]").innerHTML = `<img src="${wlEsc(image)}" referrerpolicy="no-referrer" alt="">`;
		root.querySelectorAll("[data-img]").forEach((x) => x.classList.toggle("on", x === b));
	}));
	const prio = $("prio");
	prio.addEventListener("click", (e) => {
		const b = e.target.closest("[data-p]");
		if (!b) return;
		prio.dataset.p = b.dataset.p;
		prio.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
	});
	const save = $("save");
	if (opts.focusSave !== false) setTimeout(() => save.focus(), 0);
	save.addEventListener("click", async () => {
		save.disabled = true;
		const priceInput = $("price").value.trim();
		const body = {
			url: page.url, image, title: $("title").value, note: $("note").value,
			price: priceInput, currency: page.currency, shop: page.shop, details: page.details,
			priority: Number(prio.dataset.p), list_id: $("list").value, skip_fetch: true,
		};
		// Preis nur als Zahl übernehmen, wenn er nicht von Hand geändert wurde
		if (priceInput === (page.price || "") && page.price_amount != null) body.price_amount = page.price_amount;
		const r = await wlRpc({ type: "api", path: "/api/items", method: "POST", body });
		if (!r.ok) {
			save.disabled = false;
			const err = $("err");
			err.hidden = false;
			err.textContent = r.error === "Failed to fetch" ? "Server nicht erreichbar, bist du im Heimnetz?" : r.error;
			return;
		}
		await wlRpc({ type: "set", values: { lastList: body.list_id } });
		const l = lists.data.find((x) => x.id === body.list_id);
		root.innerHTML = `<div class="stack">${head}<div class="done">${wlIcon("circle-check", 28)}<div>Gemerkt in <b>${wlEsc(l?.name)}</b></div>
			<div class="muted">${wlEsc(r.data.price || "Ohne Preis")} · ${wlDate(r.data.created_at)}</div>
			<a class="btn" href="${wlEsc(server)}/liste/${wlEsc(body.list_id)}" target="_blank" rel="noopener">Liste ansehen</a></div></div>`;
		opts.onSaved && opts.onSaved(r.data, l);
	});
}
