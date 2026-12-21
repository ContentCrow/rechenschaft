# Sicherheit

Rechenschaft verwaltet Geschäftsdaten: Rechnungen, Belege, Kundendaten. Sicherheitsprobleme nehmen
wir deshalb ernst, auch als ehrenamtliches Projekt.

## Sicherheitslücke melden

**Bitte nicht öffentlich als Issue melden.** Stattdessen:

1. **Bevorzugt:** über GitHub → Reiter „Security“ → „Report a vulnerability“ (private Meldung, nur für
   die Maintainer sichtbar).
2. **Alternativ:** per E-Mail an info@rechenschaft.org mit dem Betreff „Sicherheit“.

Hilfreich sind: betroffene Version und Plattform, Schritte zum Nachvollziehen, mögliche Auswirkungen
und, falls vorhanden, ein Vorschlag zur Behebung. Bitte keine echten Geschäftsdaten mitschicken.

## Was dann passiert

- Wir bestätigen den Eingang in der Regel innerhalb einer Woche.
- Wir prüfen die Meldung, halten dich auf dem Laufenden und stimmen den Zeitpunkt der Veröffentlichung
  mit dir ab.
- Behobene Lücken erscheinen in den Release Notes. Auf Wunsch nennen wir dich als Finderin oder Finder.
- Eine Belohnung (Bug Bounty) gibt es nicht.

## Unterstützte Versionen

Sicherheitskorrekturen gibt es für die jeweils **neueste Version**. Solange es noch keine stabile
Version gibt, ist das die neueste Vorabversion.

Das Paket für macOS 12 enthält Electron 43. Endet dessen Pflege (voraussichtlich im Januar 2027), gibt
es dort keine Korrekturen für Chromium und Node.js mehr
([ADR 0013](docs/adr/0013-eigenes-paket-fuer-macos-12.md)). Unser eigener Code bleibt auf demselben Stand
wie in den anderen Paketen.

Die Desktop-App **meldet** neue Versionen, installiert sie aber nicht selbst
([ADR 0011](docs/adr/0011-updates-bis-zur-signatur-nur-melden.md)). Bitte die Update-Suche unter
Einstellungen → Updates einschalten und gemeldete Versionen von der Release-Seite installieren. Ohne
eingeschaltete Suche erfährst du von Korrekturen nur dort.

## Umfang

Gemeint sind die Desktop-App, der Handy-Begleiter, die Sicherungs- und Abgleichformate und der
Update-Weg. Nicht gemeint sind Fehler in Betriebssystem, Browser oder fremden Diensten (z. B. dem
gewählten Cloud-Speicher). Diese bitte dem jeweiligen Anbieter melden.

Wie die App ihre Daten schützt und welche Bedrohungen berücksichtigt sind, beschreibt das
[Bedrohungsmodell](docs/sicherheit/BEDROHUNGSMODELL.md).
