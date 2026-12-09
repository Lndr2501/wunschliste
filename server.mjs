// Wunschliste: Links sammeln und in Listen sortieren. Node >= 22.13 (node:sqlite), keine Abhängigkeiten.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createHmac, randomBytes, randomUUID, timingSafeEqual, createHash } from "node:crypto";
import { readFile, writeFile, mkdir, stat, unlink } from "node:fs/promises";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC = join(ROOT, "public");
const DATA = process.env.DATA_DIR || join(ROOT, "data");
const PORT = Number(process.env.PORT || 8000);
const PASSWORD = process.env.APP_PASSWORD || "";
const SESSION_DAYS = 400;
const PRICE_CHECK = process.env.PRICE_CHECK !== "0";

if (!PASSWORD) {
	console.error("APP_PASSWORD fehlt.");
	process.exit(1);
}

await mkdir(join(DATA, "images"), { recursive: true });

// Sitzungsschlüssel: einmal erzeugt, bleibt in DATA. Passwortwechsel macht alle Sitzungen ungültig.
const secretFile = join(DATA, "session.key");
if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString("hex"), { mode: 0o600 });
const SECRET = readFileSync(secretFile, "utf8").trim() + "|" + createHash("sha256").update(PASSWORD).digest("hex");

// ---------- Preise ----------
const CURRENCIES = [
	[/€|\beur\b|euro/i, "EUR"], [/\bchf\b|\bfr\.|sfr/i, "CHF"], [/£|\bgbp\b/i, "GBP"],
	[/\busd\b|us\$|\$/i, "USD"], [/\bpln\b|zł/i, "PLN"], [/\bsek\b/i, "SEK"], [/\bdkk\b/i, "DKK"], [/\bnok\b/i, "NOK"], [/\bczk\b|kč/i, "CZK"],
];
/** "1.299,00 €", "€1,299.99", "150 € VB", "CHF 59.–", "1'299.–" → { amount, currency } */
export function parsePrice(text, fallbackCurrency) {
	if (text == null) return { amount: null, currency: fallbackCurrency || null };
	if (typeof text === "number") return { amount: Number.isFinite(text) ? text : null, currency: fallbackCurrency || null };
	const s = String(text).replace(/ /g, " ");
	let currency = fallbackCurrency || null;
	for (const [re, code] of CURRENCIES) if (re.test(s)) { currency = code; break; }
	const m = s.match(/\d[\d.,'’ ]*/);
	if (!m) return { amount: null, currency };
	let n = m[0].replace(/[ '’]/g, "").replace(/[.,]$/, "");
	const lastDot = n.lastIndexOf("."), lastComma = n.lastIndexOf(",");
	if (lastDot >= 0 && lastComma >= 0) {
		const dec = lastDot > lastComma ? "." : ",";
		n = n.replace(dec === "." ? /,/g : /\./g, "").replace(dec, ".");
	} else if (lastComma >= 0) {
		const parts = n.split(",");
		n = parts.length === 2 && parts[1].length !== 3 ? parts.join(".") : parts.join("");
	} else if (lastDot >= 0) {
		const parts = n.split(".");
		n = parts.length === 2 && parts[1].length !== 3 ? n : parts.join("");
	}
	const amount = Number(n);
	return { amount: Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null, currency };
}
export function formatPrice(amount, currency) {
	if (amount == null || amount === "" || !Number.isFinite(Number(amount))) return null;
	try {
		return new Intl.NumberFormat("de-DE", { style: "currency", currency: currency || "EUR" }).format(Number(amount));
	} catch { return `${Number(amount).toFixed(2)} ${currency || ""}`.trim(); }
}

// ---------- Datenbank ----------
const db = new DatabaseSync(join(DATA, "wunschliste.db"));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS lists (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	emoji TEXT NOT NULL DEFAULT '',
	share_id TEXT UNIQUE,
	sort INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
	id TEXT PRIMARY KEY,
	list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
	url TEXT NOT NULL,
	title TEXT NOT NULL,
	image TEXT,
	image_local INTEGER NOT NULL DEFAULT 0,
	price TEXT,
	note TEXT,
	priority INTEGER NOT NULL DEFAULT 2,
	status TEXT NOT NULL DEFAULT 'open',
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS items_list ON items(list_id, status, created_at);
CREATE INDEX IF NOT EXISTS items_url ON items(url);
CREATE TABLE IF NOT EXISTS price_history (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
	amount REAL NOT NULL,
	currency TEXT,
	seen_at INTEGER NOT NULL,
	source TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS price_history_item ON price_history(item_id, seen_at);
`);
// Spalten, die nach Version 1.0 dazugekommen sind
function addColumn(table, name, def) {
	const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
	if (!cols.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
}
addColumn("lists", "color", "TEXT NOT NULL DEFAULT 'clay'");
addColumn("items", "price_amount", "REAL");
addColumn("items", "currency", "TEXT");
addColumn("items", "price_seen_at", "INTEGER");
addColumn("items", "checked_at", "INTEGER");
addColumn("items", "shop", "TEXT");
addColumn("items", "details", "TEXT");
for (const it of db.prepare("SELECT id, price, created_at FROM items WHERE price IS NOT NULL AND price_amount IS NULL").all()) {
	const p = parsePrice(it.price);
	if (p.amount == null) continue;
	db.prepare("UPDATE items SET price_amount = ?, currency = ?, price_seen_at = ? WHERE id = ?").run(p.amount, p.currency, it.created_at, it.id);
	db.prepare("INSERT INTO price_history (item_id, amount, currency, seen_at, source) VALUES (?, ?, ?, ?, 'add')").run(it.id, p.amount, p.currency, it.created_at);
}
for (const it of db.prepare("SELECT id, url FROM items WHERE shop IS NULL").all()) {
	db.prepare("UPDATE items SET shop = ? WHERE id = ?").run(hostOf(it.url), it.id);
}
if (db.prepare("SELECT COUNT(*) AS n FROM lists").get().n === 0) {
	db.prepare("INSERT INTO lists (id, name, color, sort, created_at) VALUES (?, ?, 'clay', 0, ?)").run(randomUUID(), "Wunschliste", Date.now());
}

const COLORS = ["clay", "amber", "moss", "teal", "slate", "plum"];
const ITEM_COLS = `i.*,
	(SELECT amount FROM price_history h WHERE h.item_id = i.id ORDER BY seen_at ASC, id ASC LIMIT 1) AS price_first_amount,
	(SELECT seen_at FROM price_history h WHERE h.item_id = i.id ORDER BY seen_at ASC, id ASC LIMIT 1) AS price_first_at,
	(SELECT COUNT(*) FROM price_history h WHERE h.item_id = i.id) AS price_points`;
const q = {
	lists: db.prepare(`
		SELECT l.id, l.name, l.color, l.share_id, l.sort, l.created_at,
			(SELECT COUNT(*) FROM items i WHERE i.list_id = l.id AND i.status = 'open') AS open_count,
			(SELECT COUNT(*) FROM items i WHERE i.list_id = l.id AND i.status = 'got') AS got_count,
			(SELECT SUM(price_amount) FROM items i WHERE i.list_id = l.id AND i.status = 'open') AS open_sum
		FROM lists l ORDER BY l.sort, l.created_at`),
	list: db.prepare("SELECT id, name, color, share_id, sort, created_at FROM lists WHERE id = ?"),
	listByShare: db.prepare("SELECT * FROM lists WHERE share_id = ?"),
	item: db.prepare(`SELECT ${ITEM_COLS} FROM items i WHERE i.id = ?`),
	itemsByList: db.prepare(`SELECT ${ITEM_COLS} FROM items i WHERE i.list_id = ? ORDER BY i.created_at DESC`),
	itemsAll: db.prepare(`SELECT ${ITEM_COLS} FROM items i ORDER BY i.created_at DESC`),
	itemsByUrl: db.prepare(`SELECT i.id, i.list_id, i.status, i.price_amount, i.currency, i.created_at, l.name AS list_name, l.color
		FROM items i JOIN lists l ON l.id = i.list_id WHERE i.url = ?`),
	history: db.prepare("SELECT amount, currency, seen_at, source FROM price_history WHERE item_id = ? ORDER BY seen_at ASC, id ASC"),
	lastPoint: db.prepare("SELECT amount, currency, seen_at FROM price_history WHERE item_id = ? ORDER BY seen_at DESC, id DESC LIMIT 1"),
	addPoint: db.prepare("INSERT INTO price_history (item_id, amount, currency, seen_at, source) VALUES (?, ?, ?, ?, ?)"),
};

// ---------- Hilfen ----------
const now = () => Date.now();
const json = (res, status, body, headers = {}) => {
	const data = JSON.stringify(body);
	res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
	res.end(data);
};
const fail = (res, status, message) => json(res, status, { error: message });
const str = (v, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const optStr = (v, max) => { const s = str(v, max); return s || null; };
function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; } }

const DETAIL_KEYS = ["brand", "availability", "condition", "location", "seller", "sku", "gtin", "description", "original_price", "rating", "review_count", "category", "negotiable", "shipping", "listed_at", "color", "size"];
function cleanDetails(d, base = {}) {
	const out = { ...base };
	if (d && typeof d === "object") {
		for (const k of DETAIL_KEYS) {
			if (d[k] === undefined) continue;
			const v = str(d[k], k === "description" ? 600 : 200);
			if (v) out[k] = v; else delete out[k];
		}
	}
	return Object.keys(out).length ? out : null;
}
function parseDetails(s) { try { return s ? JSON.parse(s) : null; } catch { return null; } }

function sign(payload) { return createHmac("sha256", SECRET).update(payload).digest("base64url"); }
function makeToken() {
	const p = `v1.${now()}.${randomBytes(6).toString("base64url")}`;
	return `${p}.${sign(p)}`;
}
function checkToken(token) {
	if (!token || typeof token !== "string") return false;
	const i = token.lastIndexOf(".");
	if (i < 0) return false;
	const p = token.slice(0, i), sig = token.slice(i + 1);
	const expected = sign(p);
	if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
	const ts = Number(p.split(".")[1]);
	return Number.isFinite(ts) && now() - ts < SESSION_DAYS * 864e5;
}
function passwordOk(input) {
	const a = createHash("sha256").update(String(input ?? "")).digest();
	const b = createHash("sha256").update(PASSWORD).digest();
	return timingSafeEqual(a, b);
}
function cookies(req) {
	const out = {};
	for (const part of (req.headers.cookie || "").split(";")) {
		const i = part.indexOf("=");
		if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
	}
	return out;
}
function authed(req) {
	const h = req.headers.authorization || "";
	if (h.startsWith("Bearer ") && checkToken(h.slice(7))) return true;
	return checkToken(cookies(req).ws_session);
}
async function body(req, limit = 256 * 1024) {
	const chunks = [];
	let size = 0;
	for await (const c of req) {
		size += c.length;
		if (size > limit) throw Object.assign(new Error("zu groß"), { status: 413 });
		chunks.push(c);
	}
	if (!size) return {};
	try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
	catch { throw Object.assign(new Error("Ungültiges JSON"), { status: 400 }); }
}
export function normalizeUrl(raw) {
	let s = str(raw, 4000);
	if (!s) return null;
	if (!/^https?:\/\//i.test(s)) s = "https://" + s;
	try {
		const u = new URL(s);
		if (!["http:", "https:"].includes(u.protocol)) return null;
		// Tracking-Parameter weg, damit derselbe Artikel als Duplikat erkannt wird.
		for (const k of [...u.searchParams.keys()]) {
			if (/^(utm_|fbclid$|gclid$|mc_|ref_?$|_ga$|pd_rd_|pf_rd_|psc$|th$|smid$|spm$|srsltid$|_trkparms$|_trksid$|hash$|amdata$|mkcid$|mkrid$|campid$|toolid$|customid$|var$)/i.test(k)) u.searchParams.delete(k);
		}
		u.hash = "";
		return u.toString();
	} catch { return null; }
}

// Login-Bremse: 10 Fehlversuche pro 15 Minuten und IP.
const attempts = new Map();
function rateLimited(ip) {
	const t = now(), a = (attempts.get(ip) || []).filter((x) => t - x < 15 * 60e3);
	attempts.set(ip, a);
	return a.length >= 10;
}

// ---------- Preis beobachten ----------
/** Neuer Preis für einen Eintrag: Verlauf nur bei Änderung, „gesehen am“ immer. */
function recordPrice(itemId, amount, currency, source, at = now()) {
	if (amount == null || !Number.isFinite(amount)) return false;
	const last = q.lastPoint.get(itemId);
	const changed = !last || Math.abs(last.amount - amount) >= 0.005 || (currency && last.currency && currency !== last.currency);
	if (changed) q.addPoint.run(itemId, amount, currency || last?.currency || null, at, source);
	const cur = currency || last?.currency || null;
	db.prepare("UPDATE items SET price_amount = ?, currency = ?, price = ?, price_seen_at = ?, updated_at = CASE WHEN ? THEN ? ELSE updated_at END WHERE id = ?")
		.run(amount, cur, formatPrice(amount, cur), at, changed ? 1 : 0, at, itemId);
	return changed;
}

// ---------- Metadaten einer Seite holen ----------
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
function decodeEntities(s) {
	return s
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
		.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
		.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
		.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}
function metaContent(html, ...keys) {
	for (const key of keys) {
		const k = key.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&");
		const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${k}["'][^>]*content=["']([^"']+)["']`, "i");
		const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${k}["']`, "i");
		const m = html.match(re1) || html.match(re2);
		if (m) return decodeEntities(m[1]).trim();
	}
	return null;
}
function findProduct(node) {
	if (!node || typeof node !== "object") return null;
	if (Array.isArray(node)) { for (const n of node) { const r = findProduct(n); if (r) return r; } return null; }
	const t = node["@type"];
	if (t === "Product" || t === "ProductGroup" || (Array.isArray(t) && t.includes("Product"))) return node;
	return findProduct(node["@graph"]) || null;
}
const schemaWord = (v) => (typeof v === "string" ? v.replace(/^https?:\/\/schema\.org\//, "") : null);
const AVAIL = { InStock: "Auf Lager", OutOfStock: "Ausverkauft", PreOrder: "Vorbestellbar", BackOrder: "Nachbestellt", LimitedAvailability: "Wenige verfügbar", SoldOut: "Ausverkauft", Discontinued: "Nicht mehr erhältlich", OnlineOnly: "Nur online", InStoreOnly: "Nur im Laden" };
const COND = { NewCondition: "Neu", UsedCondition: "Gebraucht", RefurbishedCondition: "Generalüberholt", DamagedCondition: "Beschädigt" };
export function parseMeta(html, pageUrl) {
	const out = { title: null, image: null, price_amount: null, currency: null, shop: null, details: {} };
	for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
		try {
			let p = findProduct(JSON.parse(m[1].trim()));
			if (!p) continue;
			if (p["@type"] === "ProductGroup" && Array.isArray(p.hasVariant) && p.hasVariant[0]) p = { ...p.hasVariant[0], name: p.name || p.hasVariant[0].name };
			out.title ||= p.name || null;
			const img = Array.isArray(p.image) ? p.image[0] : p.image;
			out.image ||= typeof img === "string" ? img : img?.url || img?.contentUrl || null;
			let offer = Array.isArray(p.offers) ? p.offers[0] : p.offers;
			if (offer?.offers) offer = Array.isArray(offer.offers) ? offer.offers[0] : offer.offers;
			const amount = offer?.price ?? offer?.lowPrice ?? offer?.priceSpecification?.price;
			if (out.price_amount == null && amount != null) {
				const pp = parsePrice(amount, offer?.priceCurrency || offer?.priceSpecification?.priceCurrency);
				out.price_amount = pp.amount; out.currency = pp.currency;
			}
			const d = out.details;
			d.brand ||= typeof p.brand === "string" ? p.brand : p.brand?.name;
			d.sku ||= p.sku || p.mpn;
			d.gtin ||= p.gtin13 || p.gtin || p.gtin12 || p.gtin8 || p.gtin14;
			d.description ||= typeof p.description === "string" ? p.description.replace(/\s+/g, " ").slice(0, 600) : undefined;
			d.availability ||= AVAIL[schemaWord(offer?.availability)] || undefined;
			d.condition ||= COND[schemaWord(offer?.itemCondition || p.itemCondition)] || undefined;
			d.color ||= p.color;
			if (p.aggregateRating?.ratingValue) { d.rating ||= String(p.aggregateRating.ratingValue); d.review_count ||= String(p.aggregateRating.reviewCount || p.aggregateRating.ratingCount || ""); }
			d.seller ||= offer?.seller?.name;
		} catch {}
	}
	out.title ||= metaContent(html, "og:title", "twitter:title");
	if (!out.title) { const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i); if (t) out.title = decodeEntities(t[1]).replace(/\s+/g, " ").trim(); }
	out.image ||= metaContent(html, "og:image:secure_url", "og:image", "twitter:image", "twitter:image:src");
	if (!out.image) { const l = html.match(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i); if (l) out.image = l[1]; }
	if (out.price_amount == null) {
		const pp = parsePrice(metaContent(html, "product:price:amount", "og:price:amount", "price"), metaContent(html, "product:price:currency", "og:price:currency", "priceCurrency"));
		out.price_amount = pp.amount; out.currency = pp.currency;
	}
	out.details.availability ||= metaContent(html, "product:availability", "og:availability") || undefined;
	out.details.brand ||= metaContent(html, "product:brand", "og:brand") || undefined;
	out.shop = metaContent(html, "og:site_name") || hostOf(pageUrl);
	if (out.image) { try { out.image = new URL(decodeEntities(out.image), pageUrl).toString(); } catch { out.image = null; } }
	if (out.title) out.title = out.title.slice(0, 300);
	for (const k of Object.keys(out.details)) if (!out.details[k]) delete out.details[k];
	return out;
}
async function fetchMeta(url) {
	try {
		const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: "follow", headers: { "user-agent": UA, accept: "text/html,*/*", "accept-language": "de-DE,de;q=0.9,en;q=0.7" } });
		if (!r.ok || !(r.headers.get("content-type") || "").includes("html")) return {};
		// Nur die ersten 1,5 MB lesen, das reicht für <head> und JSON-LD.
		const reader = r.body.getReader();
		let html = "", size = 0;
		const dec = new TextDecoder();
		while (size < 1.5e6) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.length;
			html += dec.decode(value, { stream: true });
		}
		reader.cancel().catch(() => {});
		return parseMeta(html, r.url || url);
	} catch { return {}; }
}
function fallbackTitle(url) {
	try {
		const u = new URL(url);
		const last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || "").replace(/[-_]+/g, " ").replace(/\.\w+$/, "");
		return (last && last.length > 3 ? `${last} – ` : "") + u.hostname.replace(/^www\./, "");
	} catch { return url; }
}

// Produktbild lokal ablegen: Shops löschen Bilder, sobald ein Artikel verschwindet.
async function cacheImage(itemId, imageUrl) {
	if (!imageUrl || !/^https?:/i.test(imageUrl)) return;
	try {
		const r = await fetch(imageUrl, { signal: AbortSignal.timeout(10000), headers: { "user-agent": UA, accept: "image/*" } });
		const type = r.headers.get("content-type") || "";
		if (!r.ok || !type.startsWith("image/")) return;
		const buf = Buffer.from(await r.arrayBuffer());
		if (buf.length > 6e6 || buf.length < 200) return;
		await writeFile(join(DATA, "images", itemId), buf);
		await writeFile(join(DATA, "images", itemId + ".type"), type.split(";")[0]);
		db.prepare("UPDATE items SET image_local = 1 WHERE id = ?").run(itemId);
	} catch {}
}
async function dropImage(itemId) {
	for (const f of [itemId, itemId + ".type"]) await unlink(join(DATA, "images", f)).catch(() => {});
}

function present(item) {
	if (!item) return item;
	const { image_local, checked_at, emoji, ...rest } = item;
	return {
		...rest,
		price: item.price_amount != null ? formatPrice(item.price_amount, item.currency) : item.price,
		details: parseDetails(item.details),
		thumb: image_local ? `/img/${item.id}?v=${item.updated_at}` : item.image,
	};
}

// ---------- API ----------
async function api(req, res, url) {
	const path = url.pathname;
	const method = req.method;

	if (path === "/api/health") return json(res, 200, { ok: true });

	if (path === "/api/login" && method === "POST") {
		const ip = req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket.remoteAddress || "?";
		if (rateLimited(ip)) return fail(res, 429, "Zu viele Versuche, in 15 Minuten nochmal");
		const b = await body(req);
		if (!passwordOk(b.password)) {
			attempts.get(ip).push(now());
			return fail(res, 401, "Falsches Passwort");
		}
		const token = makeToken();
		const secure = (req.headers["x-forwarded-proto"] || "") === "https" ? "; Secure" : "";
		return json(res, 200, { token }, {
			"set-cookie": `ws_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`,
		});
	}
	if (path === "/api/logout" && method === "POST") {
		return json(res, 200, { ok: true }, { "set-cookie": "ws_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" });
	}

	// Öffentliche Teilen-Ansicht (nur Listen, die geteilt wurden; Notizen bleiben privat).
	let m = path.match(/^\/api\/share\/([\w-]{8,64})$/);
	if (m && method === "GET") {
		const list = q.listByShare.get(m[1]);
		if (!list) return fail(res, 404, "Diese Liste gibt es nicht mehr");
		const items = q.itemsByList.all(list.id).filter((i) => i.status === "open").map((i) => {
			const p = present(i);
			return { id: p.id, url: p.url, title: p.title, thumb: p.thumb, price: p.price, price_amount: p.price_amount, shop: p.shop, priority: p.priority, created_at: p.created_at };
		});
		return json(res, 200, { list: { name: list.name, color: list.color }, items });
	}

	if (!authed(req)) return fail(res, 401, "Nicht angemeldet");

	if (path === "/api/me" && method === "GET") return json(res, 200, { ok: true });

	if (path === "/api/lists" && method === "GET") return json(res, 200, q.lists.all());
	if (path === "/api/lists" && method === "POST") {
		const b = await body(req);
		const name = str(b.name, 80);
		if (!name) return fail(res, 400, "Name fehlt");
		const id = randomUUID();
		const sort = (db.prepare("SELECT MAX(sort) AS s FROM lists").get().s ?? 0) + 1;
		const color = COLORS.includes(b.color) ? b.color : COLORS[sort % COLORS.length];
		db.prepare("INSERT INTO lists (id, name, color, sort, created_at) VALUES (?, ?, ?, ?, ?)").run(id, name, color, sort, now());
		return json(res, 201, q.list.get(id));
	}
	m = path.match(/^\/api\/lists\/([\w-]+)$/);
	if (m) {
		const list = q.list.get(m[1]);
		if (!list) return fail(res, 404, "Liste nicht gefunden");
		if (method === "PATCH") {
			const b = await body(req);
			const name = b.name !== undefined ? str(b.name, 80) : list.name;
			if (!name) return fail(res, 400, "Name fehlt");
			let share = list.share_id;
			if (b.shared === true && !share) share = randomBytes(9).toString("base64url");
			if (b.shared === false) share = null;
			if (b.newShareLink === true) share = randomBytes(9).toString("base64url");
			db.prepare("UPDATE lists SET name = ?, color = ?, share_id = ?, sort = ? WHERE id = ?").run(
				name, COLORS.includes(b.color) ? b.color : list.color, share, Number.isInteger(b.sort) ? b.sort : list.sort, list.id,
			);
			return json(res, 200, q.list.get(list.id));
		}
		if (method === "DELETE") {
			if (q.lists.all().length <= 1) return fail(res, 400, "Die letzte Liste bleibt stehen");
			const ids = db.prepare("SELECT id FROM items WHERE list_id = ?").all(list.id);
			db.prepare("DELETE FROM lists WHERE id = ?").run(list.id);
			for (const { id } of ids) await dropImage(id);
			return json(res, 200, { ok: true });
		}
	}

	if (path === "/api/items" && method === "GET") {
		const listId = url.searchParams.get("list");
		const rows = listId ? q.itemsByList.all(listId) : q.itemsAll.all();
		return json(res, 200, rows.map(present));
	}
	if (path === "/api/lookup" && method === "GET") {
		const u = normalizeUrl(url.searchParams.get("url"));
		return json(res, 200, u ? q.itemsByUrl.all(u) : []);
	}
	// Erweiterung meldet den aktuellen Preis einer offenen Seite. Nur gespeicherte Links werden aktualisiert.
	if (path === "/api/observe" && method === "POST") {
		const b = await body(req);
		const u = normalizeUrl(b.url);
		if (!u) return json(res, 200, []);
		const matches = q.itemsByUrl.all(u);
		const p = b.price_amount != null ? parsePrice(Number(b.price_amount), b.currency) : parsePrice(b.price, b.currency);
		for (const it of matches) {
			if (p.amount != null && !(it.currency && p.currency && it.currency !== p.currency && it.price_amount != null)) recordPrice(it.id, p.amount, p.currency || it.currency, "seen");
			if (b.availability) {
				const cur = parseDetails(db.prepare("SELECT details FROM items WHERE id = ?").get(it.id).details) || {};
				cur.availability = str(b.availability, 200);
				db.prepare("UPDATE items SET details = ? WHERE id = ?").run(JSON.stringify(cur), it.id);
			}
		}
		return json(res, 200, matches.map((it) => present(q.item.get(it.id))).map((it) => ({ ...it, list_name: matches.find((x) => x.id === it.id)?.list_name })));
	}
	if (path === "/api/preview" && method === "POST") {
		const b = await body(req);
		const u = normalizeUrl(b.url);
		if (!u) return fail(res, 400, "Das ist kein Link");
		const meta = await fetchMeta(u);
		return json(res, 200, {
			url: u, title: meta.title || fallbackTitle(u), image: meta.image || null,
			price: formatPrice(meta.price_amount, meta.currency), price_amount: meta.price_amount ?? null, currency: meta.currency || null,
			shop: meta.shop || hostOf(u), details: meta.details || null, existing: q.itemsByUrl.all(u),
		});
	}
	if (path === "/api/items" && method === "POST") {
		const b = await body(req);
		const u = normalizeUrl(b.url);
		if (!u) return fail(res, 400, "Das ist kein Link");
		const list = q.list.get(str(b.list_id, 64)) || q.lists.all()[0];
		let title = str(b.title, 300), image = optStr(b.image, 2000);
		let p = b.price_amount != null && b.price_amount !== "" ? parsePrice(Number(b.price_amount), optStr(b.currency, 8)) : parsePrice(optStr(b.price, 60), optStr(b.currency, 8));
		let shop = optStr(b.shop, 120), details = cleanDetails(b.details);
		if (!title || !image || p.amount == null) {
			const meta = title && image && b.skip_fetch ? {} : await fetchMeta(u);
			title ||= meta.title || fallbackTitle(u);
			image ||= meta.image || null;
			if (p.amount == null && meta.price_amount != null) p = { amount: meta.price_amount, currency: meta.currency };
			shop ||= meta.shop || null;
			details = cleanDetails(meta.details, details || {});
		}
		if (image && !/^https?:\/\//i.test(image)) image = null;
		const id = randomUUID(), t = now();
		const prio = [1, 2, 3].includes(b.priority) ? b.priority : 2;
		const priceText = p.amount != null ? formatPrice(p.amount, p.currency) : optStr(b.price, 60);
		db.prepare(`INSERT INTO items (id, list_id, url, title, image, price, note, priority, status, created_at, updated_at, shop, details)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`).run(id, list.id, u, title, image, priceText, optStr(b.note, 2000), prio, t, t, shop || hostOf(u), details ? JSON.stringify(details) : null);
		if (p.amount != null) recordPrice(id, p.amount, p.currency, "add", t);
		await cacheImage(id, image);
		return json(res, 201, present(q.item.get(id)));
	}
	m = path.match(/^\/api\/items\/([\w-]+)(\/history|\/refresh)?$/);
	if (m) {
		const item = q.item.get(m[1]);
		if (!item) return fail(res, 404, "Eintrag nicht gefunden");
		if (m[2] === "/history" && method === "GET") return json(res, 200, q.history.all(item.id));
		if (m[2] === "/refresh" && method === "POST") {
			const meta = await fetchMeta(item.url);
			db.prepare("UPDATE items SET checked_at = ? WHERE id = ?").run(now(), item.id);
			const changed = meta.price_amount != null ? recordPrice(item.id, meta.price_amount, meta.currency || item.currency, "check") : null;
			if (meta.details?.availability) {
				const cur = parseDetails(item.details) || {};
				cur.availability = meta.details.availability;
				db.prepare("UPDATE items SET details = ? WHERE id = ?").run(JSON.stringify(cur), item.id);
			}
			return json(res, 200, { found: meta.price_amount != null, changed, item: present(q.item.get(item.id)) });
		}
		if (m[2]) return fail(res, 404, "Unbekannter Pfad");
		if (method === "PATCH") {
			const b = await body(req);
			const next = { ...item };
			if (b.title !== undefined) next.title = str(b.title, 300) || item.title;
			if (b.note !== undefined) next.note = optStr(b.note, 2000);
			if (b.url !== undefined) next.url = normalizeUrl(b.url) || item.url;
			if ([1, 2, 3].includes(b.priority)) next.priority = b.priority;
			if (["open", "got"].includes(b.status)) next.status = b.status;
			if (b.list_id !== undefined && q.list.get(b.list_id)) next.list_id = b.list_id;
			if (b.details !== undefined) next.details = JSON.stringify(cleanDetails(b.details, parseDetails(item.details) || {}) || {});
			let newImage = false;
			if (b.image !== undefined) {
				const img = optStr(b.image, 2000);
				if (img !== item.image && (!img || /^https?:\/\//i.test(img))) { next.image = img; next.image_local = 0; newImage = true; }
			}
			next.updated_at = now();
			db.prepare(`UPDATE items SET list_id=?, url=?, title=?, image=?, image_local=?, note=?, priority=?, status=?, details=?, updated_at=? WHERE id=?`)
				.run(next.list_id, next.url, next.title, next.image, next.image_local, next.note, next.priority, next.status, next.details, next.updated_at, item.id);
			if (b.price !== undefined) {
				const p = parsePrice(optStr(b.price, 60), item.currency);
				if (p.amount != null && p.amount !== item.price_amount) recordPrice(item.id, p.amount, p.currency, "manual");
				if (!optStr(b.price, 60)) db.prepare("UPDATE items SET price = NULL, price_amount = NULL WHERE id = ?").run(item.id);
			}
			if (newImage) { await dropImage(item.id); await cacheImage(item.id, next.image); }
			return json(res, 200, present(q.item.get(item.id)));
		}
		if (method === "DELETE") {
			db.prepare("DELETE FROM items WHERE id = ?").run(item.id);
			await dropImage(item.id);
			return json(res, 200, { ok: true });
		}
	}

	if (path === "/api/export" && method === "GET") {
		return json(res, 200, {
			exported_at: new Date().toISOString(), lists: q.lists.all(), items: q.itemsAll.all().map(present),
			price_history: db.prepare("SELECT * FROM price_history ORDER BY item_id, seen_at").all(),
		}, { "content-disposition": `attachment; filename="wunschliste-${new Date().toISOString().slice(0, 10)}.json"` });
	}

	return fail(res, 404, "Unbekannter Pfad");
}

// ---------- Tägliche Preisprüfung ----------
// Höchstens ein Abruf alle 30 s, jeder offene Eintrag etwa einmal am Tag. Viele Shops sperren Server-Abrufe;
// dann bleibt es bei den Preisen, die die Erweiterung beim Besuch der Seite meldet.
let checking = false;
async function priceCheckRound() {
	if (checking) return;
	checking = true;
	try {
		const due = db.prepare(`SELECT id, url, currency, details FROM items WHERE status = 'open'
			AND (checked_at IS NULL OR checked_at < ?) AND (price_seen_at IS NULL OR price_seen_at < ?)
			ORDER BY checked_at IS NOT NULL, checked_at LIMIT 20`).all(now() - 22 * 36e5, now() - 22 * 36e5);
		for (const it of due) {
			const meta = await fetchMeta(it.url);
			db.prepare("UPDATE items SET checked_at = ? WHERE id = ?").run(now(), it.id);
			if (meta.price_amount != null && q.item.get(it.id)) recordPrice(it.id, meta.price_amount, meta.currency || it.currency, "check");
			await new Promise((r) => setTimeout(r, 30e3));
		}
	} catch (e) { console.error("Preisprüfung:", e.message); }
	finally { checking = false; }
}

// ---------- Statische Dateien ----------
const TYPES = {
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json",
	".zip": "application/zip", ".xpi": "application/x-xpinstall", ".ico": "image/x-icon", ".woff2": "font/woff2",
};
async function serveStatic(req, res, url) {
	let p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
	let file = join(PUBLIC, p);
	if (!file.startsWith(PUBLIC)) return fail(res, 400, "Nein");
	let st = await stat(file).catch(() => null);
	if (st?.isDirectory()) { file = join(file, "index.html"); st = await stat(file).catch(() => null); }
	if (!st) {
		if (extname(p)) { res.writeHead(404); return res.end("Nicht gefunden"); }
		file = join(PUBLIC, "index.html"); // App-Routen wie /liste/… und /teilen/…
	}
	const type = TYPES[extname(file)] || "application/octet-stream";
	const headers = { "content-type": type, "x-content-type-options": "nosniff" };
	headers["cache-control"] = type.startsWith("text/html") || file.endsWith(".json") ? "no-cache" : extname(file) === ".woff2" ? "public, max-age=31536000, immutable" : "public, max-age=300";
	// .xpi ohne „attachment“, damit Firefox direkt den Installieren-Dialog zeigt.
	if (file.includes(`${PUBLIC}/downloads/`) && ![".xpi", ".json"].includes(extname(file))) headers["content-disposition"] = "attachment";
	res.writeHead(200, headers);
	res.end(await readFile(file));
}
async function serveImage(res, id) {
	if (!/^[\w-]{36}$/.test(id)) return fail(res, 404, "Kein Bild");
	try {
		const buf = await readFile(join(DATA, "images", id));
		const type = (await readFile(join(DATA, "images", id + ".type"), "utf8").catch(() => "image/jpeg")).trim();
		res.writeHead(200, { "content-type": type.startsWith("image/") && type !== "image/svg+xml" ? type : "application/octet-stream", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" });
		res.end(buf);
	} catch { fail(res, 404, "Kein Bild"); }
}

// CORS: Die Browser-Erweiterung meldet sich per Bearer-Token an (keine Cookies), daher ist * hier ungefährlich.
const CORS = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type",
	"access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
	"access-control-max-age": "86400",
};

export const server = createServer(async (req, res) => {
	const url = new URL(req.url, "http://x");
	try {
		if (url.pathname.startsWith("/api/")) {
			for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
			if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
			return await api(req, res, url);
		}
		const img = url.pathname.match(/^\/img\/([\w-]+)$/);
		if (img) return await serveImage(res, img[1]);
		if (req.method !== "GET" && req.method !== "HEAD") return fail(res, 405, "Nein");
		return await serveStatic(req, res, url);
	} catch (e) {
		if (!res.headersSent) fail(res, e.status || 500, e.status ? e.message : "Serverfehler");
		if (!e.status) console.error(e);
	}
});

if (process.env.NO_LISTEN !== "1") {
	server.listen(PORT, () => console.log(`Wunschliste läuft auf :${PORT}`));
	if (PRICE_CHECK) {
		setTimeout(priceCheckRound, 5 * 60e3);
		setInterval(priceCheckRound, 60 * 60e3);
	}
	const stop = () => { server.close(); db.close(); process.exit(0); };
	process.on("SIGTERM", stop);
	process.on("SIGINT", stop);
}
