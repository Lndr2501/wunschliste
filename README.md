<p align="center"><img src="docs/screenshots/hero.png" alt="Wunschliste: Web-App am Rechner und am Handy" width="100%"></p>

# Wunschliste

**Wenn dich jemand fragt, was du dir wünschst, hast du die Antwort schon.** Du siehst im Netz etwas, das du gern hättest, und ein Klick auf „Auf die Wunschliste“ merkt es dir mit Bild, Preis, Shop und Notiz. Kommt Weihnachten oder der Geburtstag, schickst du den Link zu einer Liste, und andere sehen, was du dir wünschst und wo es das gibt.

Die Wunschliste läuft auf deinem eigenen Server. Sie besteht aus einer Web-App und einer Erweiterung für Firefox und Chrome. Der Server ist eine einzige Node-Datei ohne Abhängigkeiten und läuft in einem kleinen Docker-Container.

---

## Inhalt

- [Was sie kann](#was-sie-kann)
- [So sieht es aus](#so-sieht-es-aus)
- [So funktioniert es](#so-funktioniert-es)
- [Installation](#installation)
- [Browser-Erweiterung](#browser-erweiterung)
- [Konfiguration](#konfiguration)
- [API](#api)
- [Projektaufbau](#projektaufbau)
- [Datenschutz](#datenschutz)
- [Dank und Lizenz](#dank-und-lizenz)

## Was sie kann

**Merken, wo du gerade bist**
- Auf Produktseiten setzt die Erweiterung einen Knopf **„Auf die Wunschliste“** direkt neben den Kaufen-Button. Das klappt auf Amazon, eBay, Kleinanzeigen, Otto, Zalando, Etsy, in Shopify-Shops und überall sonst, wo es einen „In den Warenkorb“- oder „Jetzt kaufen“-Button gibt.
- Bei Artikeln, die gerade nicht lieferbar sind, steht der Knopf neben dem Merken- oder Listen-Knopf des Shops.
- Auf allen anderen Seiten (Blogartikel, Rezepte, Videos) merkst du sie über das Symbol in der Leiste, über das Kontextmenü oder mit <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>W</kbd>.
- Bist du auf der Seite eines Artikels, den du schon gemerkt hast, steht dort **„Auf der Wunschliste“** mit dem Namen der Liste. Das Fenster sagt dir, seit wann der Artikel gemerkt ist und was er damals gekostet hat.

**So viel wie möglich mitnehmen**
- Titel, Bild (mit Auswahl, wenn die Seite mehrere hat), Preis und Währung, Shop.
- Dazu, wenn die Seite es hergibt: Marke, Zustand, Verfügbarkeit, Verkäufer, Ort, „VB“, Streichpreis, Bewertung, Anzahl Bewertungen, Artikelnummer, EAN, Farbe, Größe, Versand, Einstelldatum und Beschreibung.
- Eine Notiz, wofür du es willst („Größe 44, eher breit“, „über den Esstisch“), und eine Wichtigkeit: *Irgendwann*, *Gern* oder *Unbedingt*.

**Preise im Blick**
- Jeder Preis kommt mit Zeitpunkt: **„Preis vom 08.12.2026, 19:59“**.
- Ein neuer Punkt im Preisverlauf entsteht nur, wenn sich der Preis wirklich ändert. Gemessen wird beim Merken, wenn du die Seite wieder besuchst, einmal am Tag durch den Server und von Hand.
- In der Detailansicht siehst du den Verlauf als Treppenkurve, den tiefsten und den höchsten Preis und die Änderung seit dem Merken.

**Ordnen und finden**
- Beliebig viele Listen mit Farbe, zum Beispiel „Wohnung“, „Draußen“ oder „Technik“.
- Sortieren nach *Neueste*, *Älteste*, *Günstigste*, *Teuerste*, *Wichtigste* und *Größte Preissenkung*.
- Die Suche findet Wörter in Titel, Notiz, Shop, Link und allen Details.
- Oben steht, was alle offenen Wünsche zusammen kosten.
- Was du bekommen hast, markierst du als **Bekommen**. Es verschwindet dann aus der Übersicht, bleibt aber gespeichert.

**Teilen**
- Jede Liste kann einen geheimen Link bekommen. Wer ihn hat, sieht die Liste ohne Anmeldung, aber ohne deine Notizen.
- Ein neuer Link macht den alten ungültig.

**Sonst noch**
- Hell und dunkel, je nach Systemeinstellung, und fürs Handy gebaut. Als App auf den Home-Bildschirm legen geht auch.
- Export als JSON mit allen Listen, Wünschen und Preisverläufen.
- Produktbilder werden auf deinem Server gespeichert. Sie bleiben also, auch wenn der Shop den Artikel längst gelöscht hat.

## So sieht es aus

**Übersicht.** Alle Wünsche mit Preisschild, Shop, Zustand, Notiz, Datum und Liste.

![Übersicht](docs/screenshots/uebersicht.png)

**Erweiterung im Shop.** Der Knopf steht neben „In den Warenkorb“. Ein Klick öffnet das Fenster, in dem du Bild, Titel, Liste, Preis, Wichtigkeit und Notiz einstellst.

![Erweiterung: Merken direkt im Shop](docs/screenshots/erweiterung-merken.png)

**Schon gemerkt.** Besuchst du einen gemerkten Artikel wieder, sagt dir der Knopf, auf welcher Liste er steht, und das Fenster zeigt den Preis von damals.

![Erweiterung: Artikel ist schon gemerkt](docs/screenshots/erweiterung-schon-gemerkt.png)

**Detailansicht mit Preisverlauf.** Hier siehst du, wann welcher Preis galt, den tiefsten und höchsten Preis und alle Details aus dem Shop.

![Detail mit Preisverlauf](docs/screenshots/detail-preisverlauf.png)

**Am Handy.** Hell, dunkel und mit Detailansicht.

![Handy](docs/screenshots/handy.png)

**Geteilte Liste.** So sieht die Liste für alle aus, die den Link bekommen.

![Geteilte Liste](docs/screenshots/geteilte-liste.png)

<details>
<summary>Dunkle Ansicht am Rechner</summary>

![Übersicht dunkel](docs/screenshots/uebersicht-dunkel.png)

</details>

> Die Bilder zeigen Beispieldaten: Die Shops sind erfunden und die Produktfotos generiert.

## So funktioniert es

```mermaid
flowchart LR
    subgraph Browser
        CS["Content-Script<br/>Knopf neben „Kaufen“"]
        P["Popup<br/>Symbol in der Leiste"]
        BG["Hintergrund-Skript<br/>hält den Schlüssel"]
        WA["Web-App"]
    end
    subgraph Server["Dein Server (Docker)"]
        API["server.mjs<br/>node:http"]
        DB[("SQLite<br/>wunschliste.db")]
        IMG[["Produktbilder"]]
        CRON["Preisprüfung<br/>stündlich"]
    end
    Shops(("Shops"))

    CS -- Nachricht --> BG
    P -- Nachricht --> BG
    BG -- "Bearer-Token" --> API
    WA -- "Cookie" --> API
    API --- DB
    API --- IMG
    CRON -- "Preis lesen" --> Shops
    CRON --- DB
```

### Server

`server.mjs` ist eine einzige Datei. Sie nutzt nur, was in Node steckt: `node:http` für die Anfragen und `node:sqlite` für die Datenbank (WAL-Modus). Es gibt also kein `npm install`. Im Datenverzeichnis liegen nur drei Dinge:

```
data/
├── wunschliste.db     Listen, Wünsche, Preisverläufe
├── images/            die Produktbilder, eine Datei pro Wunsch
└── session.key        zufälliger Schlüssel für die Anmeldung
```

Ältere Datenbanken bringt der Server beim Start selbst auf den neuesten Stand. Neue Spalten werden ergänzt, nichts wird gelöscht.

### Wie die Erweiterung den Kaufen-Button findet

Jeder Shop baut seinen Button anders. Statt einer Regel pro Shop gibt es eine allgemeine Erkennung, die ein paar Signale gewichtet:

1. **Text.** Klare Kaufwörter wie „In den Warenkorb“, „Jetzt kaufen“, „Sofort-Kaufen“, „Add to cart“ oder „Ajouter au panier“ zählen am meisten.
2. **Attribute.** IDs und Klassen wie `add-to-cart`, `buy-now` oder `buybox` zählen auch, aber nur zusammen mit einem passenden Wort.
3. **Schwache Wörter.** „Nachricht schreiben“, „Preis vorschlagen“, „Bieten“ oder „Jetzt buchen“ zählen nur, wenn die Seite sonst klar nach Artikel aussieht. Dafür sorgen ein schema.org-Produkt, `og:type=product`, ein Preis im Markup oder ein bekannter Marktplatz.
4. **Ausschlüsse.** Was in Kopfzeile, Navigation, Fußzeile, Cookie-Banner, Empfehlungen oder Karussells steht, zählt nicht. Stehen mehr als vier Kaufen-Buttons auf einer Seite ohne Produktdaten, ist es eine Kategorieseite, und dort kommt kein Knopf.
5. **Größe und Lage.** Bei mehreren Treffern gewinnt der größere Button, der weiter oben steht.

Ein paar Fallen, über die echte Shops stolpern lassen:

- **Unsichtbare Klickflächen.** Amazon legt ein fast durchsichtiges `<input>` (Deckkraft 1 %) über einen gestalteten Rahmen. In dem Fall zählt der Rahmen.
- **Späte Kaufboxen.** Viele Shops bauen den Button erst nach dem Laden ein oder blenden ihn per CSS-Klasse ein. Die Erweiterung achtet in der ersten Minute deshalb auf neue Elemente und auf Klassenwechsel. Außerdem sucht sie zu festen Zeitpunkten nach und sobald du scrollst, das Fenster änderst oder in den Tab wechselst.
- **Seitenwechsel ohne Neuladen.** Ändert sich die Adresse, verschwindet der Knopf und die Suche beginnt von vorn.
- **Fremdes CSS.** Knopf und Fenster leben in einem geschlossenen Shadow DOM. Das CSS des Shops kommt also nicht an sie heran, und umgekehrt.

### Wie die Daten aus der Seite kommen

`extension/src/extract.js` liest die geöffnete Seite in dieser Reihenfolge:

1. **JSON-LD** (`Product`, `ProductGroup`, `Offer`, `Vehicle`). Fast jeder Shop liefert das für Google mit, und es ist die verlässlichste Quelle.
2. **Eigene Regeln** für Amazon, eBay, Kleinanzeigen und Vinted, deren Seiten wichtige Angaben nur im sichtbaren HTML haben.
3. **Open Graph und Microdata** (`og:title`, `og:image`, `itemprop="price"`).
4. **Ersatz.** Als Preis gilt das größte sichtbare Element, das nach Preis aussieht. Durchgestrichene Preise werden zum Streichpreis.

Preise versteht der Server in allen üblichen Schreibweisen, etwa `1.299,00 €`, `€1,299.00`, `CHF 1'299.–`, `£12.50` oder `450 € VB`.

Wenn du in der Web-App nur einen Link einfügst, holt der Server die Seite selbst und liest sie auf dieselbe Weise.

### Preisverlauf

Jede Preismessung landet in der Tabelle `price_history`, aber nur, wenn sich der Betrag geändert hat. So bleibt der Verlauf kurz und zeigt trotzdem jeden Sprung. Unabhängig davon merkt sich der Wunsch, wann der Preis zuletzt gesehen wurde.

Es gibt vier Quellen:

| Quelle   | Wann |
|----------|------|
| `add`    | beim Merken |
| `seen`   | wenn du die Seite mit installierter Erweiterung wieder besuchst |
| `check`  | Server-Prüfung: einmal pro Stunde schaut er nach Wünschen, die seit 22 Stunden nicht geprüft wurden, und holt höchstens eine Seite alle 30 Sekunden. Dazu kommt der Knopf „Prüfen“ in der Detailansicht. |
| `manual` | wenn du den Preis von Hand änderst |

### Anmeldung

- Es gibt **ein Passwort** (`APP_PASSWORD`) und keine Benutzerkonten. Die Wunschliste ist für eine Person gedacht.
- Nach der Anmeldung bekommst du einen signierten Schlüssel (HMAC-SHA256 aus `session.key` und dem Passwort). Er gilt 400 Tage.
- Wenn du das Passwort änderst, sind alle alten Schlüssel ungültig.
- Die Web-App bekommt den Schlüssel als `HttpOnly`-Cookie, die Erweiterung als Bearer-Token. Der Schlüssel bleibt im Hintergrund-Skript der Erweiterung, Shop-Seiten sehen ihn nie.
- Nach 10 Fehlversuchen in 15 Minuten nimmt der Server keine weiteren Versuche an.

## Installation

### Mit Docker

```bash
git clone https://github.com/Lndr2501/wunschliste.git
cd wunschliste
cp .env.example .env        # Passwort eintragen
docker compose up -d --build
```

Danach läuft die Web-App auf `http://127.0.0.1:8000`. Die Daten liegen im Docker-Volume `wunschliste-data`.

Davor gehört ein Reverse Proxy mit HTTPS. Mit Caddy reicht das hier:

```caddy
wunschliste.example.org {
	reverse_proxy 127.0.0.1:8000
}
```

HTTPS braucht es aus zwei Gründen: Das Passwort und der Anmeldeschlüssel sollen nicht im Klartext durchs Netz gehen, und Firefox holt Updates der Erweiterung nur über HTTPS. Der Proxy muss `X-Forwarded-Proto: https` mitschicken (Caddy macht das von selbst), dann setzt der Server das Cookie als `Secure`.

### Ohne Docker

Du brauchst Node 22.13 oder neuer.

```bash
APP_PASSWORD=geheim node server.mjs
```

## Browser-Erweiterung

### Bauen

Trag deinen Server einmal in `extension/build.local.json` ein. Die Datei landet nicht im Repo:

```json
{
	"server": "https://wunschliste.example.org",
	"geckoId": "wunschliste@example.org"
}
```

Dann bauen:

```bash
node extension/build.mjs
```

Das Skript legt diese Dateien an:

- `extension/dist/chrome/` und `extension/dist/firefox/`: die entpackten Erweiterungen
- `public/downloads/wunschliste-chrome.zip`: zum Herunterladen aus der Web-App
- `public/downloads/firefox-updates.json`: die Update-Adresse für Firefox

Statt der Datei gehen auch die Umgebungsvariablen `WUNSCHLISTE_SERVER` und `WUNSCHLISTE_GECKO_ID`.

### Chrome, Edge, Brave

1. Die ZIP-Datei aus der Web-App laden (Seitenleiste → Browser-Erweiterung) und entpacken.
2. `chrome://extensions` öffnen und oben rechts den **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** und den entpackten Ordner wählen.

Für ein Update ersetzt du den Ordner und klickst bei der Erweiterung auf **Neu laden**.

### Firefox, dauerhaft installiert

Firefox behält nur signierte Erweiterungen dauerhaft. Signieren geht kostenlos und ohne Veröffentlichung, als *unlisted* bei Mozilla:

1. Auf [addons.mozilla.org/developers/addon/api/key](https://addons.mozilla.org/developers/addon/api/key/) einen API-Schlüssel anlegen.
2. Vor jeder neuen Version `version` in `extension/manifest.base.json` erhöhen und neu bauen.
3. Signieren:
   ```bash
   WEB_EXT_API_KEY=user:… WEB_EXT_API_SECRET=… \
     npx web-ext@8 sign --channel unlisted -s extension/dist/firefox -a extension/signed
   ```
4. Die signierte Datei unter beiden Namen ablegen: `public/downloads/wunschliste-firefox.xpi` und `public/downloads/wunschliste-firefox-<version>.xpi`.
5. Den Server neu starten bzw. das Image neu bauen.

Zum Installieren klickst du in der Web-App auf den Firefox-Link und dann auf **Hinzufügen**. Neue Versionen holt sich Firefox danach selbst über `firefox-updates.json`. Sofort geht es über `about:addons` → Zahnrad → **Nach Updates suchen**.

### Bedienung

- **Erste Anmeldung:** Symbol in der Leiste anklicken, Server-Adresse prüfen, Passwort eingeben.
- **Knopf neben Kaufen-Buttons:** lässt sich im Popup unten ausschalten.
- **Kontextmenü:** „Diese Seite auf die Wunschliste“ und „Link auf die Wunschliste“.
- **Tastenkürzel:** <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>W</kbd> öffnet das Popup.

## Konfiguration

| Variable       | Standard | Bedeutung |
|----------------|----------|-----------|
| `APP_PASSWORD` | –        | Passwort für die Anmeldung. Ohne startet der Server nicht. |
| `PORT`         | `8000`   | Port des Servers |
| `DATA_DIR`     | `./data` (im Container `/data`) | Datenbank, Bilder, Schlüssel |
| `PRICE_CHECK`  | an       | `0` schaltet die automatische Preisprüfung ab |
| `TZ`           | –        | Zeitzone, z. B. `Europe/Berlin` |

## API

Alle Endpunkte unter `/api/` außer `health`, `login` und `share` brauchen eine Anmeldung, entweder über das Cookie `ws_session` oder über `Authorization: Bearer <token>`. Antworten sind JSON.

| Methode | Pfad | Zweck |
|---|---|---|
| `GET`  | `/api/health` | Lebenszeichen für Docker |
| `POST` | `/api/login` | `{ password }` → Cookie und `{ token }` |
| `POST` | `/api/logout` | Cookie löschen |
| `GET`  | `/api/share/:id` | geteilte Liste, ohne Notizen, ohne Anmeldung |
| `GET`  | `/api/lists` | alle Listen mit Anzahl und Summe |
| `POST` | `/api/lists` | `{ name, color }` |
| `PATCH` / `DELETE` | `/api/lists/:id` | umbenennen, Farbe, `shared`, `newShareLink`, löschen |
| `GET`  | `/api/items?list=` | Wünsche, optional nur einer Liste |
| `POST` | `/api/items` | merken: `url`, optional `title`, `image`, `price_amount`, `currency`, `note`, `priority`, `details` |
| `PATCH` / `DELETE` | `/api/items/:id` | ändern oder löschen |
| `GET`  | `/api/items/:id/history` | Preisverlauf |
| `POST` | `/api/items/:id/refresh` | Preis sofort neu holen |
| `POST` | `/api/preview` | `{ url }` → was der Server auf der Seite findet |
| `GET`  | `/api/lookup?url=` | ist dieser Link schon gemerkt? |
| `POST` | `/api/observe` | Erweiterung meldet den aktuellen Preis einer gemerkten Seite |
| `GET`  | `/api/export` | alles als JSON |
| `GET`  | `/img/:id` | gespeichertes Produktbild |

## Projektaufbau

```
server.mjs                Server, Datenbank, Seiten auslesen, Preisprüfung
public/                   Web-App (ohne Build-Schritt)
├── index.html
├── app.js                Oberfläche
├── style.css
├── icons.js              Lucide-Icons als SVG
└── fonts/                Instrument Sans, IBM Plex Mono
extension/
├── manifest.base.json    gemeinsames Manifest (MV3)
├── build.mjs             baut Chrome- und Firefox-Variante
└── src/
    ├── content.js        Knopf neben dem Kaufen-Button
    ├── extract.js        liest Produktdaten aus der Seite
    ├── form.js           Formular für Popup und Knopf
    ├── background.js     Anmeldung, Server-Anfragen, Kontextmenü
    ├── shared.js         Einstellungen
    └── popup.*           Popup
Dockerfile, compose.yaml
```

## Datenschutz

- Die Wunschliste redet nur mit **deinem** Server. Es gibt keine Statistik, keine Werbung und keine fremden Dienste.
- Das Content-Script läuft auf allen Seiten und liest sie nur lokal. Kontakt zum Server gibt es erst, wenn ein Kaufen-Button gefunden wurde: Dann gehen Adresse und Preis der Seite an deinen Server, damit der Knopf zeigen kann, ob der Artikel schon gemerkt ist und der Preisverlauf mitwächst.
- Geteilte Listen zeigen Titel, Bild, Preis und Shop, aber keine Notizen.
- In Firefox meldet die Erweiterung `data_collection_permissions: none`.

## Dank und Lizenz

- Das Design entstand mit [**unslop**](https://github.com/heydamir/unslop) von Damir Sokolovsky: warme Papiertöne statt Standard-Grau, ein Preisschild als wiederkehrendes Motiv, keine Emoji.
- Icons: [Lucide](https://lucide.dev) (ISC).
- Schriften: [Instrument Sans](https://github.com/Instrument/instrument-sans) und [IBM Plex Mono](https://github.com/IBM/plex) (beide SIL Open Font License).

Der Code steht unter der [MIT-Lizenz](LICENSE).
