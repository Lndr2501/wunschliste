// Wunschliste – Oberfläche ohne Framework. Icons: wlIcon() aus icons.js (lucide).
const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");
const I = (n, s) => wlIcon(n, s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const day = (ts) => (ts ? new Date(ts).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");
const dayTime = (ts) => (ts ? new Date(ts).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const money = (n, cur) => { try { return new Intl.NumberFormat("de-DE", { style: "currency", currency: cur || "EUR" }).format(n); } catch { return `${n} ${cur || ""}`; } };
const PRIO = { 1: "Irgendwann", 2: "Gern", 3: "Unbedingt" };
const COLORS = { clay: "#b5654a", amber: "#b8862e", moss: "#6b8a4e", teal: "#3f8a87", slate: "#66768a", plum: "#8a5a7a" };
const SORTS = { new: "Neueste zuerst", old: "Älteste zuerst", cheap: "Preis aufsteigend", dear: "Preis absteigend", prio: "Wichtigste zuerst", drop: "Größter Preisrückgang" };
const DETAIL_LABELS = { brand: "Marke", condition: "Zustand", availability: "Verfügbarkeit", negotiable: "Preisart", location: "Ort", seller: "Verkäufer", shipping: "Versand", size: "Größe", color: "Farbe", original_price: "Statt", rating: "Bewertung", review_count: "Bewertungen", listed_at: "Inseriert", sku: "Artikelnummer", gtin: "EAN", category: "Kategorie" };
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

let state = { lists: [], items: [], listId: null, filter: "open", search: "", sort: store.get("sort", "new") };
if (!SORTS[state.sort]) state.sort = "new";

function toast(msg) {
	const t = $("#toast");
	t.textContent = msg;
	t.classList.add("show");
	clearTimeout(toast.timer);
	toast.timer = setTimeout(() => t.classList.remove("show"), 2600);
}

async function api(path, opts = {}) {
	const r = await fetch(path, {
		method: opts.method || "GET",
		headers: opts.body ? { "content-type": "application/json" } : {},
		body: opts.body ? JSON.stringify(opts.body) : undefined,
		credentials: "same-origin",
	});
	const data = await r.json().catch(() => ({}));
	if (r.status === 401 && !path.startsWith("/api/share") && path !== "/api/login") { renderLogin(); throw new Error("login"); }
	if (!r.ok) throw new Error(data.error || `Fehler ${r.status}`);
	return data;
}

// ---------- Start ----------
async function boot() {
	const share = location.pathname.match(/^\/teilen\/([\w-]+)/);
	if (share) return renderShared(share[1]);
	try { await api("/api/me"); } catch { return; }
	await loadAll();
	const m = location.pathname.match(/^\/liste\/([\w-]+)/);
	state.listId = m && state.lists.some((l) => l.id === m[1]) ? m[1] : null;
	renderMain();
	const add = new URLSearchParams(location.search).get("add");
	if (add) { history.replaceState(null, "", location.pathname); openAdd(add); }
}
async function loadAll() {
	const [lists, items] = await Promise.all([api("/api/lists"), api("/api/items")]);
	state.lists = lists;
	state.items = items;
}
async function refresh() { await loadAll(); renderMain(); }

// ---------- Anmelden ----------
function renderLogin() {
	document.title = "Wunschliste";
	app.innerHTML = `
	<div class="login"><form id="lf">
		<h1>${I("tag", 20)}Wunschliste</h1>
		<p>Deine gesammelten Wünsche, für den Moment, wenn jemand fragt</p>
		<label class="f">Passwort<input type="password" name="pw" autocomplete="current-password" autofocus required></label>
		<button class="btn primary big">Anmelden</button>
		<p class="err" id="lerr"></p>
	</form></div>`;
	$("#lf").onsubmit = async (e) => {
		e.preventDefault();
		try { await api("/api/login", { method: "POST", body: { password: e.target.pw.value } }); boot(); }
		catch (err) { $("#lerr").textContent = err.message; }
	};
}

// ---------- Hauptansicht ----------
const currentList = () => state.lists.find((l) => l.id === state.listId) || null;
const listOf = (i) => state.lists.find((l) => l.id === i.list_id);
const dropOf = (i) => (i.price_amount != null && i.price_first_amount != null ? i.price_amount - i.price_first_amount : 0);

function visibleItems() {
	const s = state.search.trim().toLowerCase();
	const rows = state.items.filter((i) =>
		(!state.listId || i.list_id === state.listId) &&
		(state.filter === "all" || i.status === state.filter) &&
		(!s || [i.title, i.note, i.shop, i.url, i.details && Object.values(i.details).join(" ")].join(" ").toLowerCase().includes(s)));
	const noPrice = (i) => i.price_amount == null;
	const by = {
		new: (a, b) => b.created_at - a.created_at,
		old: (a, b) => a.created_at - b.created_at,
		cheap: (a, b) => noPrice(a) - noPrice(b) || a.price_amount - b.price_amount,
		dear: (a, b) => noPrice(a) - noPrice(b) || b.price_amount - a.price_amount,
		prio: (a, b) => b.priority - a.priority || b.created_at - a.created_at,
		drop: (a, b) => dropOf(a) - dropOf(b) || b.created_at - a.created_at,
	}[state.sort];
	return rows.sort(by);
}

function headline(list, items) {
	const open = items.filter((i) => i.status === "open");
	const sums = {};
	for (const i of open) if (i.price_amount != null) sums[i.currency || "EUR"] = (sums[i.currency || "EUR"] || 0) + i.price_amount;
	const total = Object.entries(sums).map(([c, n]) => money(n, c)).join(" + ");
	const count = `${open.length} ${open.length === 1 ? "Wunsch" : "Wünsche"} offen`;
	return `<div><h1>${list ? esc(list.name) : "Alle Wünsche"}</h1>
		<div class="sub">${count}${total ? ` · zusammen <b>${esc(total)}</b>` : ""}</div></div>`;
}

function renderMain() {
	const list = currentList();
	document.title = list ? `${list.name} · Wunschliste` : "Wunschliste";
	const scope = state.items.filter((i) => !list || i.list_id === list.id);
	const totalOpen = state.items.filter((i) => i.status === "open").length;
	app.innerHTML = `
	<div class="shell">
		<aside class="side">
			<div class="brand"><span style="display:flex;align-items:center;gap:8px">${I("tag", 18)}Wunschliste</span>
				<button class="btn ghost icon only-s" id="menu-s" aria-label="Mehr">${I("menu", 18)}</button></div>
			<div class="nav-group">
				<div class="nav-label">Listen<button id="newlist" aria-label="Neue Liste" title="Neue Liste">${I("plus", 16)}</button></div>
				<nav class="nav">
					<button class="nav-item ${!list ? "on" : ""}" data-list=""><span class="dot box" style="--c:var(--muted)"></span><span class="name">Alle</span><span class="n">${totalOpen}</span></button>
					${state.lists.map((l) => `<button class="nav-item ${l.id === state.listId ? "on" : ""}" data-list="${l.id}"><span class="dot box" style="--c:${COLORS[l.color] || COLORS.clay}"></span><span class="name">${esc(l.name)}</span>${l.share_id ? I("share-2", 14) : ""}<span class="n">${l.open_count}</span></button>`).join("")}
					<button class="nav-item only-s" id="newlist-s">${I("plus", 16)}<span class="name">Liste</span></button>
				</nav>
			</div>
			<div class="side-foot">
				<button class="nav-item" id="ext">${I("puzzle", 16)}<span class="name">Browser-Erweiterung</span></button>
				<a class="nav-item" href="/api/export" style="text-decoration:none">${I("download", 16)}<span class="name">Export</span></a>
				<button class="nav-item" id="logout">${I("log-out", 16)}<span class="name">Abmelden</span></button>
			</div>
		</aside>
		<main class="main">
			<div class="page-head">${headline(list, scope)}
				${list ? `<button class="btn" id="editlist">${I(list.share_id ? "share-2" : "settings-2", 16)}Liste bearbeiten</button>` : ""}</div>
			<form class="add" id="addf">
				<label class="field">${I("link", 16)}<input name="url" type="text" inputmode="url" placeholder="Link einfügen" autocomplete="off" enterkeyhint="go" aria-label="Link"></label>
				<button class="btn primary big">${I("plus", 16)}Merken</button>
			</form>
			<div class="toolbar">
				<label class="field">${I("search", 16)}<input id="search" type="search" placeholder="Suchen" value="${esc(state.search)}" aria-label="Suchen"></label>
				<div class="select"><select id="sort" aria-label="Sortieren">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === state.sort ? "selected" : ""}>${v}</option>`).join("")}</select>${I("chevron-down", 16)}</div>
				<span class="spacer"></span>
				<div class="seg" id="seg">
					<button data-f="open" class="${state.filter === "open" ? "on" : ""}">Offen</button>
					<button data-f="got" class="${state.filter === "got" ? "on" : ""}">Bekommen</button>
					<button data-f="all" class="${state.filter === "all" ? "on" : ""}">Alle</button>
				</div>
			</div>
			<div id="grid"></div>
		</main>
	</div>`;
	drawGrid();

	$("#addf").onsubmit = (e) => { e.preventDefault(); const v = e.target.url.value.trim(); if (v) openAdd(v); };
	$("#addf input").addEventListener("paste", (e) => {
		const v = e.clipboardData.getData("text").trim();
		if (/^https?:\/\//i.test(v)) { e.preventDefault(); e.target.value = v; openAdd(v); }
	});
	app.querySelectorAll("[data-list]").forEach((b) => b.onclick = () => {
		state.listId = b.dataset.list || null;
		history.pushState(null, "", state.listId ? `/liste/${state.listId}` : "/");
		renderMain();
	});
	$("#newlist").onclick = $("#newlist-s").onclick = () => openListDialog(null);
	$("#editlist")?.addEventListener("click", () => openListDialog(list));
	$("#ext").onclick = openExtension;
	$("#menu-s").onclick = openMenu;
	$("#logout").onclick = logout;
	$("#seg").onclick = (e) => { const f = e.target.dataset.f; if (f) { state.filter = f; $("#seg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.f === f)); drawGrid(); } };
	$("#sort").onchange = (e) => { state.sort = e.target.value; store.set("sort", state.sort); drawGrid(); };
	$("#search").oninput = (e) => { state.search = e.target.value; drawGrid(); };
}

function drawGrid() {
	const items = visibleItems();
	$("#grid").innerHTML = items.length ? `<div class="grid">${items.map((i) => card(i)).join("")}</div>` : emptyState();
	app.querySelectorAll(".card[data-id]").forEach((c) => c.onclick = () => openItem(c.dataset.id));
}

function img(src, size = 32) {
	return src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='${I("package", size).replace(/"/g, "&quot;")}'">` : I("package", size);
}
function priceTag(i, big = false) {
	if (i.price == null || i.price === "") return `<span class="tag none ${big ? "big" : ""}">Ohne Preis</span>`;
	return `<span class="tag ${big ? "big" : ""}">${esc(i.price)}</span>`;
}
function deltaText(i) {
	const d = dropOf(i);
	if (!i.price_first_amount || Math.abs(d) < 0.01) return "";
	return `<span class="delta ${d < 0 ? "down" : "up"}">${d < 0 ? "−" : "+"}${esc(money(Math.abs(d), i.currency))}</span>`;
}

function card(i, shared = false) {
	const l = listOf(i);
	const tag = shared ? "a" : "button";
	const attrs = shared ? `href="${esc(i.url)}" target="_blank" rel="noopener noreferrer"` : `data-id="${i.id}" type="button"`;
	return `
	<${tag} class="card ${i.status === "got" ? "got" : ""}" ${attrs}>
		<div class="ph">${img(i.thumb)}${i.status === "got" ? `<span class="flag got">${I("check", 14)}Bekommen</span>` : ""}</div>
		<div class="cb">
			<div class="t">${esc(i.title)}</div>
			<div class="shop">${I("store", 14)}<span>${esc(i.shop || host(i.url))}${i.details?.condition ? ` · ${esc(i.details.condition)}` : ""}${i.details?.negotiable ? ` · ${esc(i.details.negotiable)}` : ""}</span></div>
			${!shared && i.note ? `<div class="note">${esc(i.note)}</div>` : ""}
			<div class="pr">${priceTag(i)}${shared ? "" : deltaText(i)}</div>
			<div class="foot">
				<span class="mono" title="Hinzugefügt am ${esc(dayTime(i.created_at))}">${esc(day(i.created_at))}</span>
				${i.priority === 3 ? `<span class="want">${I("heart", 12)}Unbedingt</span>` : !shared && !state.listId && l ? `<span class="list"><span class="dot" style="background:${COLORS[l.color] || COLORS.clay}"></span>${esc(l.name)}</span>` : ""}
			</div>
		</div>
	</${tag}>`;
}

function emptyState() {
	if (state.search) return `<div class="empty">${I("search", 24)}<h2>Nichts gefunden</h2><p>Kein Wunsch passt zu „${esc(state.search)}“</p></div>`;
	if (state.filter === "got") return `<div class="empty">${I("circle-check", 24)}<h2>Noch nichts bekommen</h2><p>Hier landet, was du abgehakt hast</p></div>`;
	return `<div class="empty">${I("tag", 24)}<h2>Noch nichts gemerkt</h2><p>Füge oben einen Link ein oder klick im Shop neben dem Kaufen-Button auf „Auf die Wunschliste“</p></div>`;
}

function listOptions(selected) {
	return state.lists.map((l) => `<option value="${l.id}" ${l.id === selected ? "selected" : ""}>${esc(l.name)}</option>`).join("");
}
function prioSeg(p) {
	return `<div class="seg" data-prio="${p}" role="radiogroup" aria-label="Wichtigkeit">${[1, 2, 3].map((n) => `<button type="button" data-p="${n}" class="${n === p ? "on" : ""}">${PRIO[n]}</button>`).join("")}</div>`;
}
function bindPrio(root) {
	const box = $("[data-prio]", root);
	box.onclick = (e) => {
		const b = e.target.closest("[data-p]");
		if (!b) return;
		box.dataset.prio = b.dataset.p;
		box.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
	};
	return () => Number(box.dataset.prio);
}
function dialog(html, cls = "") {
	const d = document.createElement("dialog");
	d.className = cls;
	d.innerHTML = html;
	document.body.append(d);
	d.addEventListener("close", () => d.remove());
	d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
	d.showModal();
	return d;
}
function factsTable(details, extra = []) {
	const rows = [...extra];
	for (const [k, label] of Object.entries(DETAIL_LABELS)) if (details?.[k]) rows.push([label, details[k]]);
	return rows.length ? `<dl class="facts">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : "";
}

// ---------- Hinzufügen ----------
async function openAdd(raw) {
	const listId = state.listId || store.get("lastList") || state.lists[0]?.id;
	const d = dialog(`<form class="dlg" method="dialog"><h3>Wunsch merken</h3><div class="prev"><div class="big-tile"><span class="spin"></span></div><p class="hint">Hole Titel, Bild und Preis</p></div></form>`);
	let p;
	try { p = await api("/api/preview", { method: "POST", body: { url: raw } }); }
	catch (e) { d.close(); return toast(e.message); }
	if (!d.open) return;
	const f = $("form", d);
	f.innerHTML = `
		<h3>Wunsch merken</h3>
		${p.existing.length ? `<p class="notice">${I("circle-check", 16)}<span>Schon gemerkt in ${[...new Set(p.existing.map((x) => esc(x.list_name)))].join(", ")}, seit ${day(p.existing[0].created_at)}</span></p>` : ""}
		<div class="prev"><div class="big-tile">${img(p.image)}</div>
			<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:8px">
				<label class="f">Titel<textarea name="title" rows="2" required>${esc(p.title)}</textarea></label>
				<span class="shop-link">${I("store", 14)}${esc(p.shop || host(p.url))}</span>
			</div></div>
		<div class="row">
			<label class="f">Liste<select name="list">${listOptions(listId)}</select></label>
			<label class="f">Preis<input name="price" value="${esc(p.price || "")}" placeholder="49,90 €"></label>
		</div>
		<label class="f">Wichtigkeit${prioSeg(2)}</label>
		<label class="f">Notiz<textarea name="note" rows="2" placeholder="Wofür? Größe, Farbe …"></textarea></label>
		${factsTable(p.details)}
		<details class="more"><summary>Bild-Link ${I("chevron-down", 14)}</summary><div><input class="plain" name="image" value="${esc(p.image || "")}" placeholder="https://…/bild.jpg" aria-label="Bild-Link"></div></details>
		<div class="actions"><button type="button" class="btn ghost" onclick="this.closest('dialog').close()">Abbrechen</button><button class="btn primary" id="save">${I("tag", 16)}Merken</button></div>`;
	const prio = bindPrio(f);
	f.onsubmit = async (e) => {
		e.preventDefault();
		$("#save", f).disabled = true;
		const body = { url: p.url, title: f.title.value, price: f.price.value, currency: p.currency, note: f.note.value, image: f.image.value, list_id: f.list.value, priority: prio(), shop: p.shop, details: p.details, skip_fetch: true };
		if (f.price.value === (p.price || "") && p.price_amount != null) body.price_amount = p.price_amount;
		try {
			const item = await api("/api/items", { method: "POST", body });
			store.set("lastList", f.list.value);
			d.close();
			const l = state.lists.find((x) => x.id === item.list_id);
			toast(`Gemerkt in ${l ? l.name : "der Liste"}`);
			refresh();
		} catch (err) { toast(err.message); $("#save", f).disabled = false; }
	};
}

// ---------- Preisverlauf ----------
function chart(points, item) {
	// Treppenlinie: ein Preis gilt, bis ein neuer gesehen wird
	const end = Math.max(Date.now(), item.price_seen_at || 0);
	const pts = points.map((p) => [p.seen_at, p.amount]);
	const t0 = pts[0][0], t1 = Math.max(end, t0 + 864e5);
	const vals = pts.map((p) => p[1]);
	let lo = Math.min(...vals), hi = Math.max(...vals);
	if (hi - lo < 0.01) { lo -= 1; hi += 1; }
	const pad = (hi - lo) * 0.15;
	lo -= pad; hi += pad;
	const W = 320, H = 96;
	const x = (t) => ((t - t0) / (t1 - t0)) * W;
	const y = (v) => H - ((v - lo) / (hi - lo)) * H;
	let dpath = `M${x(pts[0][0]).toFixed(1)},${y(pts[0][1]).toFixed(1)}`;
	for (let k = 1; k < pts.length; k++) dpath += ` H${x(pts[k][0]).toFixed(1)} V${y(pts[k][1]).toFixed(1)}`;
	dpath += ` H${W}`;
	const minV = Math.min(...vals), maxV = Math.max(...vals);
	return `
	<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Preisverlauf von ${esc(money(vals[0], item.currency))} auf ${esc(money(vals.at(-1), item.currency))}">
		<line class="gr" x1="0" x2="${W}" y1="${y(minV).toFixed(1)}" y2="${y(minV).toFixed(1)}" stroke-dasharray="2 4"/>
		<line class="gr" x1="0" x2="${W}" y1="${y(maxV).toFixed(1)}" y2="${y(maxV).toFixed(1)}" stroke-dasharray="2 4"/>
		<path class="ln" d="${dpath}"/>
	</svg>
	<div class="chart-axis mono"><span>${esc(day(t0))}</span><span class="range">tiefster ${esc(money(minV, item.currency))} · höchster ${esc(money(maxV, item.currency))}</span><span>heute</span></div>`;
}

async function priceSection(i, box) {
	const seen = i.price_seen_at ? `Preis vom ${dayTime(i.price_seen_at)}` : i.price ? "Preis beim Hinzufügen" : "Noch kein Preis gefunden";
	let hist = [];
	try { hist = await api(`/api/items/${i.id}/history`); } catch {}
	const first = hist[0];
	const change = first && i.price_amount != null && Math.abs(i.price_amount - first.amount) >= 0.01
		? `<span class="delta ${i.price_amount < first.amount ? "down" : "up"}">${i.price_amount < first.amount ? "−" : "+"}${esc(money(Math.abs(i.price_amount - first.amount), i.currency))} seit ${esc(day(first.seen_at))}</span>`
		: first ? `<span class="hint">unverändert seit ${esc(day(first.seen_at))}</span>` : "";
	box.innerHTML = `
		<div class="price-top">${priceTag(i, true)}${change}
			<button type="button" class="btn" id="recheck" title="Preis jetzt im Shop nachsehen">${I("refresh-cw", 14)}Prüfen</button></div>
		<div class="mono muted">${esc(seen)}${i.details?.original_price ? ` · statt ${esc(i.details.original_price)}` : ""}</div>
		${hist.length >= 2 ? chart(hist, i) : ""}`;
	$("#recheck", box).onclick = async (e) => {
		const b = e.currentTarget;
		b.disabled = true;
		b.innerHTML = `<span class="spin"></span>Prüfe`;
		try {
			const r = await api(`/api/items/${i.id}/refresh`, { method: "POST" });
			toast(!r.found ? "Shop gibt den Preis nicht heraus, öffne die Seite mit der Erweiterung" : r.changed ? `Neuer Preis: ${r.item.price}` : "Preis unverändert");
			const idx = state.items.findIndex((x) => x.id === i.id);
			if (idx >= 0) state.items[idx] = r.item;
			priceSection(r.item, box);
		} catch (err) { toast(err.message); b.disabled = false; }
	};
}

// ---------- Eintrag ----------
function openItem(id) {
	const i = state.items.find((x) => x.id === id);
	if (!i) return;
	const extra = [["Hinzugefügt", dayTime(i.created_at)]];
	if (i.updated_at && i.updated_at - i.created_at > 60e3) extra.push(["Geändert", dayTime(i.updated_at)]);
	const d = dialog(`<form class="dlg">
		<div class="split">
			<div style="display:flex;flex-direction:column;gap:12px">
				<div class="big-tile">${img(i.thumb, 40)}</div>
				<a class="btn" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${I("external-link", 16)}Im Shop öffnen</a>
			</div>
			<div style="display:flex;flex-direction:column;gap:16px;min-width:0">
				<div class="dlg-head"><div style="flex:1;min-width:0">
					<textarea class="title-in" name="title" rows="2" aria-label="Titel" required>${esc(i.title)}</textarea>
					<a class="shop-link" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${I("store", 14)}${esc(i.shop || host(i.url))}</a></div>
					<button type="button" class="btn ghost icon" aria-label="Schließen" onclick="this.closest('dialog').close()">${I("x", 18)}</button></div>
				<div class="price-block" id="pb"><span class="spin"></span></div>
				<div class="row">
					<label class="f">Liste<select name="list">${listOptions(i.list_id)}</select></label>
					<label class="f">Preis von Hand<input name="price" value="${esc(i.price || "")}" placeholder="49,90 €"></label>
				</div>
				<label class="f">Wichtigkeit${prioSeg(i.priority)}</label>
				<label class="f">Notiz<textarea name="note" rows="2" placeholder="Wofür? Größe, Farbe …">${esc(i.note || "")}</textarea></label>
				${factsTable(i.details, extra)}
				${i.details?.description ? `<details class="more"><summary>Beschreibung ${I("chevron-down", 14)}</summary><div><p class="hint">${esc(i.details.description)}</p></div></details>` : ""}
				<details class="more"><summary>Link und Bild ${I("chevron-down", 14)}</summary><div>
					<label class="f">Link<input name="url" value="${esc(i.url)}"></label>
					<label class="f">Bild-Link<input name="image" value="${esc(i.image || "")}"></label>
				</div></details>
			</div>
		</div>
		<div class="actions">
			<button type="button" class="btn ghost danger left" id="del">${I("trash-2", 16)}Löschen</button>
			<button type="button" class="btn" id="got">${i.status === "got" ? `${I("undo-2", 16)}Wieder offen` : `${I("check", 16)}Bekommen`}</button>
			<button class="btn primary">Speichern</button>
		</div>
	</form>`, "wide");
	const f = $("form", d);
	priceSection(i, $("#pb", f));
	const prio = bindPrio(f);
	const save = async (extra = {}) => {
		const body = { title: f.title.value, note: f.note.value, list_id: f.list.value, url: f.url.value, image: f.image.value, priority: prio(), ...extra };
		if (f.price.value !== (i.price || "")) body.price = f.price.value;
		await api(`/api/items/${i.id}`, { method: "PATCH", body });
		d.close();
		refresh();
	};
	f.onsubmit = async (e) => { e.preventDefault(); try { await save(); toast("Gespeichert"); } catch (err) { toast(err.message); } };
	$("#got", f).onclick = async () => {
		try { await save({ status: i.status === "got" ? "open" : "got" }); toast(i.status === "got" ? "Wieder auf der Liste" : "Abgehakt"); } catch (err) { toast(err.message); }
	};
	$("#del", f).onclick = async () => {
		if (!confirm(`„${i.title}“ löschen?`)) return;
		try { await api(`/api/items/${i.id}`, { method: "DELETE" }); d.close(); toast("Gelöscht"); refresh(); } catch (err) { toast(err.message); }
	};
}

// ---------- Listen ----------
function openListDialog(list) {
	const shareUrl = list?.share_id ? `${location.origin}/teilen/${list.share_id}` : "";
	let color = list?.color || Object.keys(COLORS)[state.lists.length % 6];
	const d = dialog(`<form class="dlg">
		<h3>${list ? "Liste bearbeiten" : "Neue Liste"}</h3>
		<label class="f">Name<input name="name" value="${esc(list?.name || "")}" placeholder="Geburtstag, Wohnung, Technik" required></label>
		<div style="display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--text-2)">Farbe
			<div class="colors">${Object.entries(COLORS).map(([k, c]) => `<button type="button" data-c="${k}" class="${k === color ? "on" : ""}" aria-label="Farbe ${k}"><span class="dot" style="background:${c};width:12px;height:12px"></span></button>`).join("")}</div></div>
		${list ? `<div style="display:flex;flex-direction:column;gap:8px">
			<span style="font-size:13px;color:var(--text-2)">Teilen</span>
			${shareUrl
				? `<div class="share"><input readonly value="${esc(shareUrl)}" aria-label="Link zum Teilen"><button type="button" class="btn" id="copy">${I("copy", 16)}Kopieren</button></div>
					<p class="hint">Wer den Link hat, sieht die offenen Wünsche mit Bild und Preis. Notizen bleiben privat</p>
					<div><button type="button" class="btn ghost" id="unshare">Link abschalten</button></div>`
				: `<div><button type="button" class="btn" id="doshare">${I("share-2", 16)}Link zum Teilen erstellen</button></div>`}
		</div>` : ""}
		<div class="actions">
			${list ? `<button type="button" class="btn ghost danger left" id="del">${I("trash-2", 16)}Liste löschen</button>` : ""}
			<button type="button" class="btn ghost" onclick="this.closest('dialog').close()">Abbrechen</button>
			<button class="btn primary">${list ? "Speichern" : "Anlegen"}</button>
		</div>
	</form>`);
	const f = $("form", d);
	$(".colors", f).onclick = (e) => {
		const b = e.target.closest("[data-c]");
		if (!b) return;
		color = b.dataset.c;
		f.querySelectorAll("[data-c]").forEach((x) => x.classList.toggle("on", x === b));
	};
	f.onsubmit = async (e) => {
		e.preventDefault();
		try {
			const l = list
				? await api(`/api/lists/${list.id}`, { method: "PATCH", body: { name: f.name.value, color } })
				: await api("/api/lists", { method: "POST", body: { name: f.name.value, color } });
			d.close();
			state.listId = l.id;
			history.pushState(null, "", `/liste/${l.id}`);
			refresh();
		} catch (err) { toast(err.message); }
	};
	const reshare = async (shared) => {
		try { await api(`/api/lists/${list.id}`, { method: "PATCH", body: { shared } }); d.close(); await refresh(); openListDialog(currentList()); } catch (err) { toast(err.message); }
	};
	$("#doshare", f)?.addEventListener("click", () => reshare(true));
	$("#unshare", f)?.addEventListener("click", () => reshare(false));
	$("#copy", f)?.addEventListener("click", async () => {
		try { await navigator.clipboard.writeText(shareUrl); toast("Link kopiert"); } catch { $(".share input", f).select(); }
	});
	$("#del", f)?.addEventListener("click", async () => {
		const n = state.items.filter((i) => i.list_id === list.id).length;
		if (!confirm(`Liste „${list.name}“${n ? ` mit ${n} Einträgen` : ""} löschen?`)) return;
		try { await api(`/api/lists/${list.id}`, { method: "DELETE" }); d.close(); state.listId = null; history.pushState(null, "", "/"); refresh(); } catch (err) { toast(err.message); }
	});
}

// ---------- Erweiterung, Menü ----------
function openExtension() {
	const bookmarklet = `javascript:location.href='${location.origin}/?add='+encodeURIComponent(location.href)`;
	dialog(`<form class="dlg">
		<div class="dlg-head"><h3>Browser-Erweiterung</h3><button type="button" class="btn ghost icon" aria-label="Schließen" onclick="this.closest('dialog').close()">${I("x", 18)}</button></div>
		<p class="hint" style="font-size:14px">Neben jedem Kaufen-Button erscheint „Auf die Wunschliste“. Überall sonst merkt das Symbol in der Symbolleiste die offene Seite, Tastenkürzel <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>W</kbd></p>
		<div class="row">
			<a class="btn primary" href="/downloads/wunschliste-firefox.xpi">${I("download", 16)}Firefox</a>
			<a class="btn" href="/downloads/wunschliste-chrome.zip">${I("download", 16)}Chrome</a>
		</div>
		<p class="hint"><b>Firefox:</b> anklicken, „Fortfahren zur Installation“, dann „Hinzufügen“. Bleibt dauerhaft installiert und holt sich neue Versionen selbst</p>
		<ol class="steps">
			<li><b>Chrome:</b> ZIP laden und entpacken, den Ordner danach liegen lassen</li>
			<li><code>chrome://extensions</code> öffnen, oben rechts „Entwicklermodus“ an</li>
			<li>„Entpackte Erweiterung laden“ und den Ordner wählen</li>
		</ol>
		<p class="hint">Danach einmal aufs Symbol klicken und mit dem Passwort anmelden</p>
		<details class="more"><summary>Ohne Erweiterung: Lesezeichen ${I("chevron-down", 14)}</summary><div>
			<p class="hint">Diesen Knopf in die Lesezeichenleiste ziehen: <a href="${esc(bookmarklet)}" class="btn" onclick="event.preventDefault()">${I("tag", 14)}Merken</a></p>
		</div></details>
	</form>`);
}
function openMenu() {
	const d = dialog(`<div class="dlg">
		<div class="dlg-head"><h3>Mehr</h3><button type="button" class="btn ghost icon" aria-label="Schließen" onclick="this.closest('dialog').close()">${I("x", 18)}</button></div>
		<button class="btn" id="m-ext" style="justify-content:flex-start">${I("puzzle", 16)}Browser-Erweiterung</button>
		<a class="btn" href="/api/export" style="justify-content:flex-start">${I("download", 16)}Export</a>
		<button class="btn danger" id="m-out" style="justify-content:flex-start">${I("log-out", 16)}Abmelden</button>
	</div>`);
	$("#m-ext", d).onclick = () => { d.close(); openExtension(); };
	$("#m-out", d).onclick = () => { d.close(); logout(); };
}
async function logout() { await api("/api/logout", { method: "POST" }); renderLogin(); }

// ---------- Geteilte Liste (öffentlich) ----------
async function renderShared(id) {
	try {
		const { list, items } = await api(`/api/share/${id}`);
		document.title = `${list.name} · Wunschliste`;
		items.sort((a, b) => b.priority - a.priority || b.created_at - a.created_at);
		app.innerHTML = `
		<main class="shared">
			<header><span class="brand" style="padding:0">${I("tag", 18)}Wunschliste</span>
				<h1>${esc(list.name)}</h1><p>${items.length} ${items.length === 1 ? "Wunsch" : "Wünsche"}, antippen öffnet den Shop</p></header>
			${items.length ? `<div class="grid">${items.map((i) => card(i, true)).join("")}</div>` : `<div class="empty">${I("circle-check", 24)}<h2>Gerade alles erfüllt</h2></div>`}
		</main>`;
	} catch (e) {
		app.innerHTML = `<div class="empty">${I("x", 24)}<h2>${esc(e.message)}</h2></div>`;
	}
}

window.addEventListener("popstate", () => {
	if (location.pathname.startsWith("/teilen/")) return boot();
	const m = location.pathname.match(/^\/liste\/([\w-]+)/);
	state.listId = m ? m[1] : null;
	if (state.lists.length) renderMain();
});

boot();
