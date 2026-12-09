// Liest aus der offenen Seite so viel wie möglich: Titel, Bild, Preis, Shop und Details.
// Muss eigenständig sein (keine äußeren Variablen), weil sie per scripting.executeScript in die Seite kopiert wird.
function wunschExtract() {
	const clean = (s, max) => (s == null ? null : String(s).replace(/\s+/g, " ").trim().slice(0, max || 300) || null);
	const txt = (sel) => clean(document.querySelector(sel)?.textContent);
	const attr = (sel, a) => clean(document.querySelector(sel)?.getAttribute(a), 2000);
	const meta = (...names) => {
		for (const n of names) {
			const v = document.querySelector(`meta[property="${n}"],meta[name="${n}"],meta[itemprop="${n}"]`)?.getAttribute("content")?.trim();
			if (v) return v;
		}
		return null;
	};
	const abs = (u) => { try { return u ? new URL(u, location.href).href : null; } catch { return null; } };
	const CUR = [[/€|\beur\b|euro/i, "EUR"], [/\bchf\b|\bfr\.|sfr/i, "CHF"], [/£|\bgbp\b/i, "GBP"], [/\busd\b|us\$|\$/i, "USD"], [/\bpln\b|zł/i, "PLN"], [/\bsek\b/i, "SEK"], [/\bdkk\b/i, "DKK"], [/\bczk\b|kč/i, "CZK"]];
	const parsePrice = (text, cur) => {
		if (text == null || text === "") return { amount: null, currency: cur || null };
		const s = String(text).replace(/ /g, " ");
		let currency = cur || null;
		if (!currency) for (const [re, c] of CUR) if (re.test(s)) { currency = c; break; }
		const m = s.match(/\d[\d.,'’ ]*/);
		if (!m) return { amount: null, currency };
		let n = m[0].replace(/[ '’]/g, "").replace(/[.,]$/, "");
		const d = n.lastIndexOf("."), c = n.lastIndexOf(",");
		if (d >= 0 && c >= 0) { const dec = d > c ? "." : ","; n = n.replace(dec === "." ? /,/g : /\./g, "").replace(dec, "."); }
		else if (c >= 0) { const p = n.split(","); n = p.length === 2 && p[1].length !== 3 ? p.join(".") : p.join(""); }
		else if (d >= 0) { const p = n.split("."); n = p.length === 2 && p[1].length !== 3 ? n : p.join(""); }
		const amount = Number(n);
		return { amount: Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null, currency };
	};
	const fmt = (amount, currency) => {
		if (amount == null) return null;
		try { return new Intl.NumberFormat("de-DE", { style: "currency", currency: currency || "EUR" }).format(amount); }
		catch { return `${amount.toFixed(2)} ${currency || ""}`.trim(); }
	};
	const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
	const host = location.hostname.replace(/^www\./, "");
	const site = (re) => re.test(host);

	let title = null, image = null, images = [], amount = null, currency = null, priceText = null;
	const d = {};
	const AVAIL = { InStock: "Auf Lager", OutOfStock: "Ausverkauft", PreOrder: "Vorbestellbar", BackOrder: "Nachbestellt", LimitedAvailability: "Wenige verfügbar", SoldOut: "Ausverkauft", Discontinued: "Nicht mehr erhältlich", OnlineOnly: "Nur online", InStoreOnly: "Nur im Laden" };
	const COND = { NewCondition: "Neu", UsedCondition: "Gebraucht", RefurbishedCondition: "Generalüberholt", DamagedCondition: "Beschädigt" };
	const word = (v) => (typeof v === "string" ? v.replace(/^https?:\/\/schema\.org\//, "") : null);

	// 1) Strukturierte Daten (die meisten Shops)
	const findProduct = (node) => {
		if (!node || typeof node !== "object") return null;
		if (Array.isArray(node)) { for (const x of node) { const r = findProduct(x); if (r) return r; } return null; }
		const t = node["@type"];
		if (t === "Product" || t === "ProductGroup" || t === "Vehicle" || t === "IndividualProduct" || (Array.isArray(t) && (t.includes("Product") || t.includes("Vehicle")))) return node;
		return findProduct(node["@graph"]) || findProduct(node.mainEntity);
	};
	for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
		try {
			let p = findProduct(JSON.parse(s.textContent));
			if (!p) continue;
			if (p["@type"] === "ProductGroup" && Array.isArray(p.hasVariant) && p.hasVariant[0]) p = { ...p.hasVariant[0], name: p.name || p.hasVariant[0].name, brand: p.brand || p.hasVariant[0].brand };
			title ||= clean(p.name);
			for (const im of [].concat(p.image || [])) { const u = typeof im === "string" ? im : im?.url || im?.contentUrl; if (u) images.push(abs(u)); }
			let o = Array.isArray(p.offers) ? p.offers[0] : p.offers;
			if (o?.offers) o = Array.isArray(o.offers) ? o.offers[0] : o.offers;
			if (amount == null) {
				const pr = parsePrice(o?.price ?? o?.lowPrice ?? o?.priceSpecification?.price, o?.priceCurrency || o?.priceSpecification?.priceCurrency);
				amount = pr.amount; currency = pr.currency;
			}
			d.brand ||= clean(typeof p.brand === "string" ? p.brand : p.brand?.name);
			d.sku ||= clean(p.sku || p.mpn);
			d.gtin ||= clean(p.gtin13 || p.gtin || p.gtin12 || p.gtin8 || p.gtin14);
			d.description ||= clean(p.description, 600);
			d.availability ||= AVAIL[word(o?.availability)] || null;
			d.condition ||= COND[word(o?.itemCondition || p.itemCondition)] || null;
			d.color ||= clean(p.color);
			d.category ||= clean(typeof p.category === "string" ? p.category : null);
			d.seller ||= clean(o?.seller?.name);
			if (p.aggregateRating?.ratingValue) { d.rating ||= clean(p.aggregateRating.ratingValue); d.review_count ||= clean(p.aggregateRating.reviewCount || p.aggregateRating.ratingCount); }
		} catch {}
	}

	// 2) Bekannte Seiten ohne (vollständige) strukturierte Daten
	if (site(/(^|\.)amazon\./)) {
		title = txt("#productTitle") || title;
		const lp = document.querySelector("#landingImage, #imgBlkFront, #ebooksImgBlkFront");
		const hi = lp?.getAttribute("data-old-hires");
		let dyn = null;
		try { dyn = Object.keys(JSON.parse(lp?.getAttribute("data-a-dynamic-image") || "{}"))[0]; } catch {}
		if (hi || dyn || lp?.src) images.unshift(hi || dyn || lp.src);
		const pe = document.querySelector("#corePrice_feature_div .a-offscreen, #corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen, #corePriceDisplay_desktop_feature_div .a-offscreen, #apex_desktop .a-offscreen, #price_inside_buybox, #newBuyBoxPrice, #kindle-price, .a-price .a-offscreen");
		if (pe?.textContent?.trim()) priceText = pe.textContent.trim();
		const was = txt("#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen, .a-price.a-text-price .a-offscreen");
		if (was) d.original_price = was;
		d.brand = clean(txt("#bylineInfo")?.replace(/^(Marke|Besuche den|Visit the|Brand)\s*:?\s*/i, "").replace(/[-\s]*Store$/i, "")) || d.brand;
		d.availability = txt("#availability span") || d.availability;
		d.rating = clean(attr("#acrPopover", "title")) || d.rating;
		d.review_count = txt("#acrCustomerReviewText") || d.review_count;
		d.seller = txt("#sellerProfileTriggerId") || txt("#merchant-info a span") || d.seller;
	}
	if (site(/(^|\.)ebay\./)) {
		title = txt("h1.x-item-title__mainTitle span, h1.x-item-title__mainTitle, #itemTitle") || title;
		priceText = txt(".x-price-primary span.ux-textspans, .x-price-primary, #prcIsum, .x-bin-price__content span") || priceText;
		const im = document.querySelector(".ux-image-carousel-item.active img, .ux-image-carousel-item img, #icImg");
		const u = im?.getAttribute("data-zoom-src") || im?.getAttribute("data-src") || im?.src;
		if (u) images.unshift(u);
		d.condition = txt(".x-item-condition-text .ux-textspans, .x-item-condition-value .ux-textspans, #vi-itm-cond") || d.condition;
		d.seller = txt(".x-sellercard-atf__info__about-seller a span, .ux-seller-section__item--seller a span") || d.seller;
		d.shipping = txt(".ux-labels-values--shipping .ux-labels-values__values .ux-textspans") || null;
		d.location = txt(".ux-labels-values--itemLocation .ux-labels-values__values .ux-textspans") || d.location;
		const bids = txt(".x-bid-count, .x-bid-price__bid-count");
		if (bids) d.negotiable = "Auktion · " + bids;
	}
	if (site(/(^|\.)kleinanzeigen\.de$|ebay-kleinanzeigen/)) {
		title = txt("#viewad-title") || title;
		const pt = txt("#viewad-price, .boxedarticle--price");
		if (pt) {
			priceText = pt;
			if (/\bVB\b/.test(pt)) d.negotiable = "VB";
			if (/verschenken/i.test(pt)) { d.negotiable = "Zu verschenken"; amount = 0; currency = "EUR"; }
		}
		const im = document.querySelector("#viewad-image, .galleryimage-element.current img, .galleryimage-element img");
		const u = im?.getAttribute("data-imgsrc") || im?.src;
		if (u) images.unshift(u);
		d.location = txt("#viewad-locality, #street-address + #viewad-locality") || d.location;
		d.seller = txt(".userprofile-vip a, .userprofile-vip, #viewad-contact .text-body-regular-strong") || d.seller;
		const extra = [...document.querySelectorAll("#viewad-extra-info span")].map((s) => s.textContent.trim()).find((s) => /\d{2}\.\d{2}\.\d{4}/.test(s));
		if (extra) d.listed_at = extra;
		const shipping = txt(".boxedarticle--details--shipping");
		if (shipping) d.shipping = shipping;
		d.description ||= clean(txt("#viewad-description-text"), 600);
		for (const li of document.querySelectorAll(".addetailslist--detail")) {
			const k = li.childNodes[0]?.textContent?.trim().toLowerCase(), v = clean(li.querySelector(".addetailslist--detail--value")?.textContent);
			if (!v) continue;
			if (k?.startsWith("zustand")) d.condition = v;
			if (k?.startsWith("marke") || k?.startsWith("hersteller")) d.brand ||= v;
		}
	}
	if (site(/(^|\.)vinted\./)) {
		title = txt("[data-testid=item-page-summary-plugin] h1, h1") || title;
		priceText = txt("[data-testid=item-price] p, [data-testid=item-price]") || priceText;
		d.condition = txt("[itemprop=status], [data-testid=item-attributes-status] [itemprop]") || d.condition;
		d.brand = txt("[itemprop=name] [itemprop=name], [data-testid=item-attributes-brand] a span") || d.brand;
		d.size = txt("[data-testid=item-attributes-size] div[itemprop], [itemprop=size]") || null;
	}

	// 3) Open Graph, Mikrodaten und Seitentitel
	title ||= clean(meta("og:title", "twitter:title")) || clean(document.querySelector("h1")?.textContent) || clean(document.title);
	const og = meta("og:image:secure_url", "og:image", "twitter:image", "twitter:image:src");
	if (og) images.push(og);
	if (amount == null && !priceText) {
		const pr = parsePrice(meta("product:price:amount", "og:price:amount"), meta("product:price:currency", "og:price:currency"));
		if (pr.amount != null) { amount = pr.amount; currency = pr.currency; }
	}
	if (amount == null && !priceText) {
		const el = document.querySelector("[itemprop=price]");
		if (el) {
			const pr = parsePrice(el.getAttribute("content") || el.textContent, document.querySelector("[itemprop=priceCurrency]")?.getAttribute("content"));
			if (pr.amount != null) { amount = pr.amount; currency = pr.currency; }
		}
	}
	d.availability ||= meta("product:availability", "og:availability");
	d.brand ||= meta("product:brand", "og:brand");

	// 4) Notfalls: auffälligster Preis im oberen Seitenbereich (größte Schrift, nicht durchgestrichen)
	if (amount == null && !priceText) {
		let best = null, bestSize = 0;
		const cands = document.querySelectorAll('[class*="price" i], [id*="price" i], [data-testid*="price" i], [class*="preis" i]');
		for (const el of [...cands].slice(0, 400)) {
			const t = el.textContent.trim();
			if (t.length > 40 || !/\d/.test(t) || !/(€|eur|chf|fr\.|\$|£)/i.test(t) || !visible(el)) continue;
			const r = el.getBoundingClientRect();
			if (r.top + scrollY > 1800) continue;
			const cs = getComputedStyle(el);
			if (cs.textDecorationLine.includes("line-through") || el.closest("del, s, strike")) { d.original_price ||= clean(t, 40); continue; }
			const size = parseFloat(cs.fontSize);
			if (size > bestSize) { best = t; bestSize = size; }
		}
		if (best) priceText = best;
	}
	if (priceText) {
		const pr = parsePrice(priceText, currency);
		if (pr.amount != null) { amount = pr.amount; currency = pr.currency || currency; }
	}
	if (amount != null && !currency) currency = { "de": "EUR", "at": "EUR", "ch": "CHF", "uk": "GBP", "com": null }[host.split(".").pop()] || "EUR";

	// Bild: notfalls größtes sichtbares Bild oben auf der Seite
	if (!images.length) {
		let best = null, area = 0;
		for (const im of document.images) {
			const r = im.getBoundingClientRect();
			const a = r.width * r.height;
			if (r.top + scrollY < 1400 && r.width > 150 && r.height > 150 && a > area && !/logo|sprite|icon|avatar/i.test(im.src)) { best = im; area = a; }
		}
		if (best) images.push(best.currentSrc || best.src);
	}
	images = [...new Set(images.map(abs).filter((u) => u && /^https?:/.test(u)))].slice(0, 6);

	const canon = document.querySelector('link[rel="canonical"]')?.href;
	let url = location.href;
	try { if (canon && new URL(canon).hostname === location.hostname && !/\/(search|s)\b/.test(new URL(canon).pathname)) url = canon; } catch {}
	const shop = clean(meta("og:site_name"), 80) || host;
	for (const k of Object.keys(d)) if (!d[k]) delete d[k];
	return {
		url,
		title: (title || "").slice(0, 300),
		image: images[0] || null,
		images,
		price: amount != null ? fmt(amount, currency) : clean(priceText, 40),
		price_amount: amount,
		currency: amount != null ? currency : null,
		shop,
		details: d,
	};
}
