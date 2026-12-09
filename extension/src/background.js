// Hintergrund: Nachrichten von Popup und Seiten-Panel, Rechtsklick-Menü.
if (typeof importScripts === "function") importScripts("shared.js", "extract.js");

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
	(async () => {
		try {
			if (msg.type === "state") {
				const s = await settings();
				return reply({ ok: true, server: s.server, token: !!s.token, lastList: s.lastList, showButton: s.showButton });
			}
			if (msg.type === "set") {
				const allowed = {};
				for (const k of ["lastList", "showButton"]) if (k in msg.values) allowed[k] = msg.values[k];
				await chrome.storage.local.set(allowed);
				return reply({ ok: true });
			}
			if (msg.type === "login") {
				const server = String(msg.server || DEFAULT_SERVER).trim().replace(/\/+$/, "");
				if (!/^https?:\/\//.test(server)) return reply({ ok: false, error: "Server-Adresse beginnt mit https://" });
				await chrome.storage.local.set({ server });
				const { token } = await call("/api/login", { method: "POST", body: { password: msg.password } });
				await chrome.storage.local.set({ token });
				return reply({ ok: true });
			}
			if (msg.type === "logout") {
				await chrome.storage.local.remove("token");
				return reply({ ok: true });
			}
			if (msg.type === "api") {
				const path = String(msg.path || "");
				if (!path.startsWith("/api/") || path.startsWith("/api/login")) return reply({ ok: false, error: "Nicht erlaubt" });
				const data = await call(path, { method: msg.method, body: msg.body });
				return reply({ ok: true, data });
			}
			reply({ ok: false, error: "Unbekannt" });
		} catch (e) {
			reply({ ok: false, error: e.message, login: !!e.login });
		}
	})();
	return true;
});

chrome.runtime.onInstalled.addListener(() => {
	chrome.contextMenus.removeAll(() => {
		chrome.contextMenus.create({ id: "page", title: "Diese Seite auf die Wunschliste", contexts: ["page", "image"] });
		chrome.contextMenus.create({ id: "link", title: "Link auf die Wunschliste", contexts: ["link"] });
	});
});

async function flash(tabId, text, color) {
	try {
		await chrome.action.setBadgeBackgroundColor({ color, tabId });
		await chrome.action.setBadgeText({ text, tabId });
		setTimeout(() => chrome.action.setBadgeText({ text: "", tabId }).catch(() => {}), 4000);
	} catch {}
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
	const { token, lastList } = await settings();
	if (!token) return flash(tab?.id, "?", "#b5442b");
	try {
		let body;
		if (info.menuItemId === "link") {
			body = { url: info.linkUrl, title: info.selectionText || "" };
		} else {
			let page = null;
			try { page = await extractFrom(tab.id); } catch {}
			body = page ? { ...page, skip_fetch: !!(page.title && page.image) } : { url: info.pageUrl || tab.url, title: tab.title };
		}
		await call("/api/items", { method: "POST", body: { ...body, list_id: lastList } });
		flash(tab?.id, "✓", "#16a34a");
	} catch (e) {
		console.warn(e);
		flash(tab?.id, "!", "#b5442b");
	}
});
