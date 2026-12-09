const root = document.getElementById("root");
const stylesheet = document.createElement("style");
stylesheet.textContent = WL_CSS;
document.head.append(stylesheet);

function footer(st) {
	const foot = document.createElement("div");
	foot.className = "foot";
	foot.innerHTML = `<label><input type="checkbox" ${st.showButton ? "checked" : ""}> Knopf neben Kaufen-Buttons</label><button type="button">Abmelden</button>`;
	foot.querySelector("input").addEventListener("change", (e) => wlRpc({ type: "set", values: { showButton: e.target.checked } }));
	foot.querySelector("button").addEventListener("click", async () => { await wlRpc({ type: "logout" }); main(); });
	root.append(foot);
}

async function showLogin(st, msg) {
	root.innerHTML = `<form class="stack" id="f">
		<div class="head"><span class="mark">${wlIcon("tag", 18)}</span>Wunschliste</div>
		<label class="f">Passwort<input type="password" name="pw" autocomplete="current-password" required></label>
		<details><summary class="muted">Server</summary><input name="server" value="${wlEsc(st.server)}" style="margin-top:8px"></details>
		<button class="btn primary">Anmelden</button>
		<div class="err">${wlEsc(msg || "")}</div>
	</form>`;
	const f = document.getElementById("f");
	f.pw.focus();
	f.addEventListener("submit", async (e) => {
		e.preventDefault();
		const r = await wlRpc({ type: "login", server: f.server.value, password: f.pw.value });
		if (r.ok) return main();
		f.querySelector(".err").textContent = r.error === "Failed to fetch" ? "Server nicht erreichbar, bist du im Heimnetz?" : r.error;
	});
}

async function main() {
	const st = await wlRpc({ type: "state" });
	if (!st.token) return showLogin(st);
	const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
	if (!tab || !/^https?:/.test(tab.url || "")) {
		root.innerHTML = `<div class="stack"><div class="head"><span class="mark">${wlIcon("tag", 18)}</span>Wunschliste<a href="${wlEsc(st.server)}" target="_blank">Öffnen ${wlIcon("external-link", 14)}</a></div><p class="muted">Diese Seite lässt sich nicht merken. Öffne einen Artikel in einem Shop</p></div>`;
		return footer(st);
	}
	let page = { url: tab.url, title: tab.title, image: null, images: [], price: null, price_amount: null, currency: null, shop: null, details: {} };
	try {
		const [out] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: wunschExtract });
		if (out?.result) page = out.result;
	} catch {}
	await wlRenderForm(root, page, { onSaved: () => setTimeout(() => window.close(), 1600) });
	footer(st);
}

main();
