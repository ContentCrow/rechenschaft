# Hinweise für die Weiterentwicklung

Rechenschaft: Desktop-App (Electron, `desktop/`) mit SvelteKit 3 / Svelte 5 (Runes), SQLite + Drizzle,
Tailwind 4. Oberfläche und Code-Kommentare auf Deutsch.

## Desktop-App

- Eine Person, keine Anmeldung: `desktopNutzer()` (`src/lib/server/betrieb.ts`) liefert den Nutzer,
  `hooks.server.ts` leitet ohne Einrichtung nach `/einrichtung`. Keine Sitzungen, keine Cookies außer
  Thema/Menü (über die Brücke in `desktop/preload.cjs`).
- Der Server läuft im Hauptprozess hinter `app://` (kein offener Port). Was die Seite vom Hauptprozess
  braucht, geht über `contextBridge` (`#lib/desktop.js`); IPC-Handler prüfen den Absender.
- Dateien immer über `speichereDatei`/`leseDatei` (`dateien.ts`) – dort werden sie verschlüsselt
  (ADR 0008). Kein Klartext in Temp-Dateien; Arbeitsordner beim Start aufräumen.
- Ende-zu-Ende-Prüfungen im echten Programm: `desktop/werkzeug/` (`abnahme.mjs`, `passwort.mjs`,
  `uebernahme.mjs`, `rueckmeldung.mjs`, `sicherung.mjs`), Voraussetzung `node testbasis.mjs`.
  Gepackt prüfen: vorher `npm run paket` – `abnahme.mjs` nimmt `paket/win-unpacked`, sobald es
  existiert (sonst prüft es einen alten Stand).
- E-Rechnungs-Prüfung: `node desktop/werkzeug/erechnung.mjs` (nach `npm run build`) prüft neu erzeugte
  XML/PDF aller Fallarten mit KoSIT, Mustang und veraPDF (läuft auch in der CI). Werkzeugversionen
  und Prüfsummen nur in `desktop/werkzeug/pruefer.json` ändern; neue Fallarten in
  `erechnungMatrix.spec.ts`.
- Datensicherung (ADR 0003, 0012, `docs/SICHERUNG.md`): restic über `resticAufruf.ts`, nie direkt
  starten; Version und Prüfsummen nur in `desktop/restic.json` ändern (vorher Signatur prüfen).
  Neue Tabellen mit Zugangsdaten in `NICHT_EXPORTIERT`. Hochgeladene Importdateien über
  `importDatei.ts` (verschlüsselt), nie roh nach `import-tmp/` schreiben.

## Dialoge – keine Browser-Dialoge

- **Verboten:** `alert()`, `confirm()`, `prompt()` (ESLint-Regel `no-alert` steht auf `error`).
- **Rückfragen** (Löschen, Zurücknehmen, Verlassen mit ungespeicherten Änderungen):
  - In Formularen: `use:enhance={mitBestaetigung('Wirklich löschen?')}` aus
    `#lib/bestaetigung.svelte.js`; mit Folge-Rückruf: `mitBestaetigung(text, () => async ({ update }) => …)`.
  - Sonst: `if (await frage('…', { knopf: 'Verlassen', gefahr: true })) …`.
  - Der Dialog selbst (`Bestaetigung.svelte`) hängt einmal im Root-Layout.
- **Eingaben mit mehreren Feldern** (z. B. Zahlung erfassen, Angebot angenommen): eigenes
  `<dialog>` mit Formular, wie in `src/routes/rechnungen/[id]/+page.svelte`.
- **Meldungen** (gespeichert, Fehler): `Hinweis.svelte` im Seiteninhalt, keine Pop-ups.
- Einzige Ausnahme: Beim Schließen des Tabs fragt der Browser selbst (`onbeforeunload`).

## Fehler und Rückmeldungen

- Unerwartete Fehler landen über `protokolliere()` (`#lib/server/protokoll.js`) im Fehlerprotokoll
  der verschlüsselten Datenbank; `handleError` und die Desktop-Hülle tun das schon. In Fehlermeldungen
  keine Geschäftsdaten (Namen, Beträge, Rechnungstexte) – Kennungen (IDs, Pfade) reichen.
- „Fehler melden“ schickt nur, was `rueckmeldung.ts` zusammenstellt, immer durch `anonymisieren.ts`
  (ADR 0010). Neue Systemangaben nur, wenn sie der Fehlersuche dienen, und nie Geschäftsdaten.
- Ende zu Ende: `desktop/werkzeug/rueckmeldung.mjs`.

## Datei-Uploads

Kein nacktes `<input type="file">`, sondern `Ablagefeld.svelte` (Drag'n'Drop + Klick, prüft `accept`
auch beim Ablegen): mit `name` für normale Formulare, `bind:dateien` für eigenes Hochladen,
`beiAuswahl` für eigene Verarbeitung (wie `BelegAuswahl`). Das Root-Layout verhindert, dass daneben
abgelegte Dateien den Tab verlassen.

## Theme

Einheitliche Größen stehen in `src/routes/theme.css` – dort ändern, nicht in Komponenten:
`ueberschrift-seite`, `ueberschrift-abschnitt`, `ueberschrift-klein`, `text-hinweis`,
`knopf-primaer`, `knopf-sekundaer`, `knopf-gefahr`, `knopf-symbol` (runder Symbolknopf mit Rand),
`knopf-rund`, `feld`, `feld-label`, `tooltip`, dazu `ueberschrift-teil`, `blatt` (weiße Karte), `fenster`
(Dialog), `reiterleiste`/`reiter`, `filterpille`, `umschalter`, `menue-eintrag`, `endsumme`.

Gestaltung (gemeinsam mit der Website rechenschaft.org, Änderungen an Farben und Schrift dort mitziehen):

- **Teal** führt zum nächsten Schritt, **Ocker** (`klaeren`) heißt „Entscheidung nötig“, **Rot** (`rot`)
  „zu spät oder falsch“, **Stein** (`stein`) „erledigt“. Zustände mit `Status.svelte` (Farbe, Symbol und
  Wort), nie nur mit Farbe.
- Je Ansicht höchstens ein `knopf-primaer`, alles andere `knopf-sekundaer` oder im Menü. Knöpfe sagen,
  was sie tun („Kunde speichern“).
- Schrift Open Sans (400/600/700), Ziffern in Spalten `tabular-nums`. Keine Versaletiketten, Verläufe oder
  Schmuckpfeile. Text mindestens 4,5:1 Kontrast, Feldränder 3:1.
- Wortmarke nur über `Wortmarke.svelte` („rechenschaft“, klein); im Fließtext „Rechenschaft“.

## Hell / Dunkel

Farben nur über die Tailwind-Skalen (stone, teal, red, amber, …) – im Dunkelmodus werden sie in
`theme.css` umdefiniert. Keine festen Farbwerte (#fff, rgb(…)) in Komponenten; Seitenhintergrund
`bg-seite`; immer dunkle Bereiche (wie die Seitenleiste) mit Klasse `immer-dunkel`.
Volles Rot (Gefahr-Knöpfe, Zähler) immer mit `bg-gefahr` – bleibt in beiden Modi dunkelrot mit weißer
Schrift. Ausnahmen: `RechnungsDokument.svelte` und `druck/notfallblatt` (Papier, bleiben hell).

## Erklärtexte

Infosätze zu einem Abschnitt nicht als Text unter die Elemente schreiben, sondern als
`<InfoTipp text="…" />` (ⓘ mit Tooltip) direkt neben die Überschrift. Ausnahme: Einstellungen,
dort dürfen Erklärungen sichtbar bleiben.

## Daten und Tests

- Echte Geschäftsdaten (Exporte, PDFs, EUR.xlsx, Word-Notizen) nie committen – sie liegen nur in
  `.local/`, `data/`, `import/` (gitignored). Auch nicht abgeschrieben in Tests: keine echten Kunden,
  Namen, Adressen oder Rechnungstexte aus echten PDFs – nur erfundene Daten („Erika Muster“,
  „Beispiel GmbH“, `example.org`). Das Repo ist öffentlich.
- Neue Abhängigkeiten nur mit Lizenz aus der Positivliste (`npm run lizenzen`). Wichtige
  Architekturentscheidungen als ADR in `docs/adr/`.
- Neue Tabellen in `vollexport.ts` (`TABELLEN` oder bewusst `NICHT_EXPORTIERT`) eintragen;
  ein Test prüft das. Nach Schemaänderungen die Feldliste in `docs/ARCHIVFORMAT.md` neu erzeugen:
  `ARCHIVFORMAT_SCHREIBEN=1 npx vitest --run archivformat`.
- Migrationen mit `npx drizzle-kit generate --name …` erzeugen; bereits veröffentlichte nie ändern.
- Vor dem Commit: `npm run check`, `npx vitest --run`, `npx prettier --check src`.
