# 0013 – Eigenes Paket für macOS 12

Status: angenommen · Datum: 2026-12-21

## Kontext

Rechenschaft nutzt Electron 45. Seit Version 44 verlangt Electron macOS 13, weil Chromium macOS 12 nicht
mehr unterstützt. Viele Intel-Macs bis etwa Baujahr 2017 bekommen von Apple nichts Neueres als macOS 12,
das Paket startet dort nicht. Electron 43 ist die letzte Reihe für macOS 12. Ihre Pflege endet
voraussichtlich am 05.01.2027. Auch macOS 12 selbst bekommt keine Sicherheitskorrekturen mehr.

## Entscheidung

- Jedes Release enthält ein drittes Mac-Paket, `Rechenschaft-…-macos12-x64.dmg`: dieselbe App mit
  Electron 43 (`desktop/paket-macos12.mjs`, `npm run paket:macos12`). Alle anderen Pakete bleiben auf
  der aktuellen Electron-Version.
- Nur für Intel. Jeder Mac mit Apple-Chip lässt sich auf macOS 13 oder neuer aktualisieren.
- Downloadseite und Installationshinweise sagen dazu, dass die Browser-Basis keine
  Sicherheitskorrekturen mehr bekommt, und empfehlen das normale Paket, wo es läuft.
- Das Paket steht nicht in der Dateiliste von `latest-mac.yml`. Sie nennt je Architektur ein Paket, zwei
  für Intel wären nicht unterscheidbar. Ein eigenes Feld `macos12` nennt seinen Dateinamen. Daran erkennt
  die App auf macOS 12, ob es eine neue Version auch für sie gibt. Fehlt das Feld, sagt sie das, statt zum
  normalen Paket zu schicken, das dort nicht startet.
- Die App weist unter Einstellungen → Updates auf die ältere Browser-Basis hin.
- `desktop/werkzeug/macpaket.mjs` prüft jedes fertige DMG im Build-Job: Signatur, Version, Electron-Version,
  Architektur und älteste macOS-Version aller Programmteile, Vorhandensein von SQLite und restic. Das
  Protokoll mit Prüfsumme verlangt `release.mjs` vor dem Herkunftsnachweis. So fällt auch ein vertauschtes
  Paket auf.
- Die Electron-Version steht nicht im Lockfile, Abhängigkeitsprüfungen sehen sie also nicht. Version und
  SHA-256 stehen deshalb fest in `desktop/paket-macos12.mjs`.

## Betrachtete Alternativen

- **Alle Pakete auf Electron 43:** Dann hätten alle eine Browser-Basis ohne Sicherheitskorrekturen.
- **Kein Paket für macOS 12:** weniger Aufwand, schließt aber gerade Menschen mit älteren Geräten aus.
- **Nur die Mindestversion in der `Info.plist` senken:** Electron 45 ist gegen macOS 13 gebaut und liefe
  auf macOS 12 nicht verlässlich.

## Folgen

- Ab dem 05.01.2027 gehört zu jedem Release ein Blick in die Sicherheitsmeldungen zu Electron und Chromium:
  Betrifft eine offene Lücke Rechenschaft (vor allem PDF, Bilder und Schriften aus fremden Belegen),
  erscheint das Paket nicht mehr.
- Der Code der App muss mit Electron 43 und der aktuellen Version laufen. Neue Electron-Funktionen vor
  dem Einsatz gegen Electron 43 prüfen.
- Die CI startet das Paket nur unter macOS 15, GitHub bietet keine Runner mit macOS 12 an.
  Ob das Paket dort startet, zeigt nur ein Test von Hand.
- Bevor die App Updates selbst installiert (ADR 0011), braucht dieses Paket einen eigenen Update-Kanal.
  Sonst bekäme es das normale Intel-Paket, das auf macOS 12 nicht startet.
- Das Paket entfällt auch, wenn die App eine neuere Electron- oder restic-Version zwingend braucht. Dann
  das Paket aus `MAC_PAKETE`, `release.mjs` und den Workflows nehmen, das Feld `macos12` entfällt mit.
