// Hintergrund: Einstellungen und Server-Aufrufe. Das Token verlässt den Hintergrund nie.
const DEFAULT_SERVER = "http://localhost:8000"; // setzt extension/build.mjs beim Bauen auf deinen Server

async function settings() {
	const s = await chrome.storage.local.get(["server", "token", "lastList", "showButton"]);
	return {
		server: (s.server || DEFAULT_SERVER).replace(/\/+$/, ""),
		token: s.token || null,
		lastList: s.lastList || null,
		showButton: s.showButton !== false,
	};
}

async function call(path, opts = {}) {
	const { server, token } = await settings();
	const r = await fetch(server + path, {
		method: opts.method || "GET",
		headers: { ...(opts.body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
		body: opts.body ? JSON.stringify(opts.body) : undefined,
	});
	const data = await r.json().catch(() => ({}));
	if (r.status === 401 && path !== "/api/login") {
		await chrome.storage.local.remove("token");
		throw Object.assign(new Error("Bitte neu anmelden"), { login: true });
	}
	if (!r.ok) throw new Error(data.error || `Fehler ${r.status}`);
	return data;
}

async function extractFrom(tabId) {
	// wunschExtract kommt aus extract.js und wird als Funktion in die Seite kopiert.
	const [out] = await chrome.scripting.executeScript({ target: { tabId }, func: wunschExtract });
	return out?.result || null;
}
