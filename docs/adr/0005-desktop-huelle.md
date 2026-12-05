# 0005 – Desktop-Hülle: Electron

Status: angenommen · Datum: 2026-11-22

## Kontext

Die App ist ein SvelteKit-Server (Node, better-sqlite3) mit über 70 serverseitigen Routendateien. PDFs
entstehen heute über Chromium (`printToPDF`) mit anschließender PDF/A-3-Aufbereitung. Für die
Desktop-App soll möglichst viel davon unverändert bleiben, damit Fehler einmal und einheitlich behoben
werden, und die PDFs sollen auf Windows, macOS und Linux gleich aussehen.

## Entscheidung

**Electron.** Der SvelteKit-Server läuft im Hauptprozess und ist nur über das eigene Protokoll
`app://rechenschaft` erreichbar, ohne offenen Port. Gedruckt wird mit der Chromium-Engine der App.

## Vergleich (22.11.2026, Windows 11, Demo-Datenbank mit 16 Rechnungen)

**Electron, gemessen am Prototyp in `desktop/`:**

| Messung | Ergebnis |
| --- | --- |
| PDF gleich wie heute (Server + playwright/Edge) | **identisch** bei 4 Rechnungen (bezahlt, offen, Storno, Entwurf): gleiche Seiten (A4), gleicher Text, gleiche Schriften, Positionsabweichung 0,000 pt |
| PDF-Erzeugung | 0,3–0,4 s je Rechnung (heute 1,0 s, beim ersten Aufruf 1,2 s statt 3,1 s) |
| Installer (NSIS, unoptimiert) | 158 MB. Davon Electron/Chromium 156 rund 110 MB, dazu ungenutzte Pakete (pdf.js-Canvas 37 MB, playwright-core, Quellen von better-sqlite3) und 50 Sprachdateien. Geschätzt nach Bereinigung: 110–120 MB |
| Start bis Anmeldeseite bedienbar | erster Start nach Installation 10 s (Virenscan), danach 2,2–2,5 s |
| Arbeitsspeicher | rund 380 MB über alle Prozesse |

**Tauri 2 mit Node-Sidecar:** nicht als Prototyp gebaut, sondern aus echten Bestandteilen abgeschätzt.
Den entscheidenden Unterschied (WebKit unter macOS und Linux) kann ein Windows-Rechner nicht messen.

| Messung | Ergebnis |
| --- | --- |
| Installer | Tauri-Hülle 3,4 MB (VoxiRay) + Node-Laufzeit 92 MB, gepackt rund 30 MB + App wie oben. Geschätzt **50–60 MB** |
| PDF | Windows: WebView2 (Chromium), voraussichtlich gleich. **macOS/Linux: WebKit**, eigene Druck-Engine mit anderen Seitenumbrüchen und Optionen. Gleiche PDFs bräuchten ein zusätzliches Chromium (+150 MB, dann größer als Electron) oder einen Umbau auf Typst |
| Server-Anbindung | Node-Sidecar auf einem localhost-Port. Braucht Zugangs-Token und Absturzbehandlung, der Port ist für andere Programme sichtbar |
| Updates | Tauri-Updater, unter macOS auch ohne Apple-Signatur |

## Begründung

Gleiche PDFs auf allen Systemen sind für Rechnungen Pflicht und mit Electron ohne Umbau erreicht,
nachweislich identisch zum heutigen Stand. Electron braucht keinen offenen Port und nur eine
Laufzeit. Der Nachteil (rund 60 MB größerer Installer, mehr Arbeitsspeicher, macOS-Updates nur mit
Apple-Signatur) wiegt weniger als ein zweiter PDF-Weg oder ein mitgeliefertes Chromium.

## Erkenntnisse aus dem Prototyp

- Für `app:` liefert die URL-Klasse als Ursprung `"null"`, damit gälten relative Weiterleitungen als
  extern und Formulare als fremd. **Lösung:** Der Protokoll-Handler gibt Anfragen intern unter
  `https://rechenschaft.invalid` an SvelteKit weiter (`.invalid` existiert nie im Netz) und bildet
  absolute Weiterleitungen zurück ab. Ein fehlender oder eigener `Origin` wird gesetzt, ein fremder
  bleibt und wird abgelehnt.
- Chromium speichert keine Cookies aus `protocol.handle`. **Lösung:** Der Hauptprozess verwaltet die
  Server-Cookies selbst. `document.cookie` ist auf `app://` leer, die Einstellungen `thema` und
  `menue` brauchen deshalb eine kleine Brücke (offen, S1).
- Electron 45 lädt sein Programm nicht mehr bei `npm install`, dafür gibt es `install-electron`
  (im `postinstall`).
- Entwicklungsumgebungen auf Electron-Basis (VS Code) setzen `ELECTRON_RUN_AS_NODE=1`. Beim Start
  aus einem solchen Terminal muss die Variable entfernt werden.
- `pdf.ts` hat einen Einhängepunkt (`globalThis.__rechenschaftDrucker`), über den die Hülle druckt.
  Der Server-Betrieb bleibt bei playwright.

## Folgen

- S1 baut auf `desktop/` auf: Paketgröße bereinigen (Sprachen, ungenutzte Pakete, playwright-core
  raus), Cookie-Brücke für `thema`/`menue`, verschlüsselte Datenbank, Desktop-Betrieb ohne Anmeldung.
- Electron-Hauptversionen mindestens zweimal im Jahr aktualisieren (Renovate).
- macOS bleibt Vorschau ohne Auto-Update, bis es ein Apple-Konto gibt (I-0002).
