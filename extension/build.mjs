// Baut die Erweiterung für Chrome und Firefox nach extension/dist/ und legt die Pakete in public/downloads/.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const base = JSON.parse(readFileSync(join(here, "manifest.base.json"), "utf8"));
// Eigene Werte: extension/build.local.json (nicht im Repo) oder Umgebungsvariablen.
const local = existsSync(join(here, "build.local.json")) ? JSON.parse(readFileSync(join(here, "build.local.json"), "utf8")) : {};
const SERVER = String(process.env.WUNSCHLISTE_SERVER || local.server || "http://localhost:8000").replace(/\/+$/, "");
const GECKO_ID = process.env.WUNSCHLISTE_GECKO_ID || local.geckoId || "wunschliste@example.invalid";
// Selbst-Updates für Firefox gehen nur über HTTPS
const UPDATE_URL = SERVER.startsWith("https://") ? `${SERVER}/downloads/firefox-updates.json` : null;
const dist = join(here, "dist");
const downloads = join(here, "..", "public", "downloads");
rmSync(dist, { recursive: true, force: true });
mkdirSync(downloads, { recursive: true });

const targets = {
	chrome: { ...base, background: { service_worker: "background.js" } },
	firefox: {
		...base,
		background: { scripts: ["shared.js", "extract.js", "background.js"] },
		browser_specific_settings: {
			gecko: {
				id: GECKO_ID,
				strict_min_version: "140.0",
				data_collection_permissions: { required: ["none"] },
				// Firefox holt neue Versionen selbst von hier
				...(UPDATE_URL ? { update_url: UPDATE_URL } : {}),
			},
		},
	},
};

for (const [name, manifest] of Object.entries(targets)) {
	const out = join(dist, name);
	cpSync(join(here, "src"), out, { recursive: true });
	writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, "\t") + "\n");
	const shared = join(out, "shared.js");
	writeFileSync(shared, readFileSync(shared, "utf8").replace(/^const DEFAULT_SERVER = .*$/m, `const DEFAULT_SERVER = ${JSON.stringify(SERVER)};`));
}

// Chrome: ZIP mit Ordner „wunschliste-erweiterung“, damit das Entpacken einen sauberen Ordner ergibt.
const stage = join(dist, "_zip");
cpSync(join(dist, "chrome"), join(stage, "wunschliste-erweiterung"), { recursive: true });
const chromeZip = join(downloads, "wunschliste-chrome.zip");
rmSync(chromeZip, { force: true });
execFileSync("zip", ["-qr", chromeZip, "wunschliste-erweiterung"], { cwd: stage });

// Firefox: Update-Manifest für die aktuelle Version
writeFileSync(join(downloads, "firefox-updates.json"), JSON.stringify({ addons: { [GECKO_ID]: { updates: [
	{ version: base.version, update_link: `${SERVER}/downloads/wunschliste-firefox-${base.version}.xpi` },
] } } }, null, 2) + "\n");

// Firefox: unsigniertes Paket (nur zum Prüfen). Das signierte .xpi legt `npm run sign:firefox` ab.
const ffZip = join(dist, "wunschliste-firefox-unsigned.zip");
execFileSync("zip", ["-qr", ffZip, "."], { cwd: join(dist, "firefox") });
console.log("Server:", SERVER, "· Firefox-ID:", GECKO_ID);
console.log("Chrome:", chromeZip);
console.log("Firefox (unsigniert):", ffZip, existsSync(join(downloads, `wunschliste-firefox-${base.version}.xpi`)) ? "· signiertes .xpi liegt bereits in downloads/" : "· noch nicht signiert");
