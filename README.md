# Rechenschaft

Rechnungen, E-Rechnung und Einnahmen-Überschuss-Rechnung für Selbstständige und Kleinunternehmen –
als Programm auf dem eigenen Rechner. Ohne Abo, ohne Konto, ohne fremde Cloud: Die Daten liegen
verschlüsselt bei dir und lassen sich jederzeit vollständig exportieren.

![Übersicht mit Kennzahlen, Monatsdiagramm und Stand heute](docs/screenshots/uebersicht.png)

<sub>Alle Screenshots zeigen erfundene Daten.</sub>

> **Status: Alpha.** Rechenschaft wird seit 2026 im Alltag genutzt (bisher als Server-Version) und
> zieht gerade auf den Desktop um. Bis zur Version 1.0 können sich Bedienung und Datenmodell noch
> ändern; Datenbank-Migrationen laufen beim Start automatisch. Testpakete für Windows, macOS (ab 13, für
> Intel-Macs auch 12) und Linux liegen unter [Releases](https://github.com/ContentCrow/rechenschaft/releases). Sie sind noch nicht
> signiert. Bitte mit Beispieldaten ausprobieren und bis zur ersten stabilen Version noch nicht produktiv einsetzen.

## Funktionen

**Rechnungen und Angebote**

- Angebote mit Gültigkeit; ein angenommenes Angebot wird mit einem Klick zur Rechnung
- Abschließen macht eine Rechnung unveränderlich (fortlaufende Nummer, archiviertes PDF);
  Korrekturen über Stornorechnung
- Zahlungen und Teilzahlungen, Status Offen / Überfällig / Bezahlt
- **E-Rechnung ausstellen**: XRechnung 3.0 (CII), zusätzlich eingebettet in ein PDF/A-3
  (ZUGFeRD-Profil XRECHNUNG) – bei jedem Push geprüft mit KoSIT-Validator, Mustang und veraPDF
- Kleinunternehmerregelung und späterer Wechsel zur Regelbesteuerung mit Steuerstatus je Zeitraum

**Ausgaben und EÜR**

- Ausgaben mit Belegen per Drag'n'Drop
- **E-Rechnungen empfangen**: XRechnung (UBL/CII) und ZUGFeRD/Factur-X → Felder werden vorbefüllt,
  das Original bleibt unverändert archiviert
- Anlagen mit Abschreibung (linear, GWG, Sammelposten), Privateinlagen/-entnahmen, Darlehen
- **Einnahmen-Überschuss-Rechnung** je Jahr nach Zahlungsdatum, mit Cash-Flow-Ansicht,
  Steuerschätzung, Druckansicht, Excel/CSV
- **DATEV-Export** für die Kanzlei: Buchungsstapel (EXTF, SKR03/SKR04) plus alle Belege als ZIP

**Kunden und Organisation**

- Kunden mit Notizen, Vereinbarungen (z. B. Stundensatz, Kontingent), Rechnungen und Angeboten
- Zeiterfassung je Kunde, To-dos als Kanban oder Verlauf
- Übersicht mit Kennzahlen je Monat/Quartal/Jahr, globale Suche, Systembenachrichtigungen,
  Hell- und Dunkelmodus

**Daten und Umzug**

- Import aus invoiz (Kunden, Artikel, Rechnungen samt Original-PDFs), aus einer Excel-EÜR und aus
  Word-Notizen
- Vollexport der gesamten Firma als ZIP in offenen Formaten ([Archivformat](docs/ARCHIVFORMAT.md))
- **Datensicherung** mit restic in Ordner, S3 oder SFTP – täglich und vor dem Beenden, verschlüsselt,
  mit Notfallblatt, monatlicher Probe und Wiederherstellung auf einem neuen Rechner, auch ohne
  Rechenschaft lesbar ([Sicherung](docs/SICHERUNG.md))
- Umzug aus der bisherigen Server-Version mit Abgleich aller Summen ([Übernahme](docs/UEBERNAHME.md))

## Ansichten

| Rechnungen                                         | Rechnung (abgeschlossen, mit E-Rechnung)   |
| -------------------------------------------------- | ------------------------------------------ |
| ![Rechnungsliste](docs/screenshots/rechnungen.png) | ![Rechnung](docs/screenshots/rechnung.png) |
| **To-dos (Kanban)**                                | **Einnahmen-Überschuss-Rechnung**          |
| ![To-dos](docs/screenshots/todos.png)              | ![EÜR](docs/screenshots/euer.png)          |

## Sicherheit

- Läuft nur lokal: kein offener Port, keine Telemetrie, keine Anmeldung bei uns
- Datenbank und abgelegte Dateien verschlüsselt; der Schlüssel liegt im Schlüsselbund des
  Betriebssystems oder – wahlweise – hinter einem Anwendungspasswort mit Wiederherstellungscode
  ([ADR 0006](docs/adr/0006-datenschluessel-und-anwendungspasswort.md),
  [ADR 0008](docs/adr/0008-dateien-verschluesselt-ablegen.md))
- Optionale Sperre nach Leerlauf
- „Fehler melden“ und „Funktion vorschlagen“ senden nur auf Knopfdruck, mit Vorschau; Namen,
  Adressen und Bankdaten werden vorher ersetzt ([ADR 0010](docs/adr/0010-rueckmeldungen.md))
- [Bedrohungsmodell](docs/sicherheit/BEDROHUNGSMODELL.md) · Sicherheitslücken bitte vertraulich
  melden, siehe [SECURITY.md](SECURITY.md)

## Technik

Electron · SvelteKit (Svelte 5, TypeScript) · SQLite mit SQLite3 Multiple Ciphers (Drizzle ORM) ·
Tailwind CSS · pdf-lib für PDF/A-3. Architekturentscheidungen stehen in [docs/adr](docs/adr).

## Entwicklung

```bash
npm install
npm run dev          # im Browser: http://localhost:5173 (ohne Verschlüsselung, Daten in data/)
```

> **Nur zum Entwickeln:** Der Browser-Start hat keine Anmeldung und keine Verschlüsselung. Nicht im
> Netz freigeben (`--host`) und nie mit echten Geschäftsdaten oder dem Profil der installierten App
> verwenden. Echte Daten gehören nur in die Desktop-App.

Desktop-App aus dem Quelltext:

```bash
npm run build
cd desktop
npm install
npm start            # oder: npm run paket (Installer in desktop/paket/)
```

Vor dem Commit: `npm run check`, `npx vitest --run`, `npx prettier --check src`. Konventionen
(Dialoge, Theme, Uploads, Tests) stehen in [CLAUDE.md](CLAUDE.md), Mitmachen in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Lizenz

[Mozilla Public License 2.0](LICENSE). Änderungen siehe [CHANGELOG.md](CHANGELOG.md).
