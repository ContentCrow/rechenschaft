# Übernahme: Vertrag für den Umzug in die Desktop-App

Was beim Umzug von der Server-Version (Docker) oder aus einem Vollexport in die Desktop-App
übernommen wird, was nicht, und wie geprüft wird, dass nichts verloren geht. Code:
`src/lib/server/uebernahme.ts`, `src/lib/server/vollexport.ts`, `src/lib/server/kennzahlen.ts`.

## Unterstützte Quellen

| Quelle | Weg | Hinweis |
| --- | --- | --- |
| Datenordner der Server-Version **0.3.0 bis 0.3.x** (`rechenschaft.db` und `dateien/`) | Willkommen → „Von der bisherigen Rechenschaft übernehmen“ | verlustfrei, auch ältere Schemastände (die Kopie wird vorher migriert) |
| Vollexport (ZIP) **Version 1 und 2** | Willkommen → „Rechenschaft-Import“ | Version 2 mit Abgleich der Kennzahlen, siehe [ARCHIVFORMAT.md](ARCHIVFORMAT.md) |
| Daten einer **neueren** Version | – | abgelehnt: zuerst die Desktop-App aktualisieren |
| Datenordner einer anderen Desktop-App (verschlüsselt) | – | abgelehnt: dort einen Vollexport erstellen und diesen übernehmen |

Gibt es in der Quelle mehrere Firmen mit Daten (Server mit mehreren Zugängen), wird eine gewählt.
Reine Admin-Konten ohne Geschäftsdaten werden nicht angeboten.

## Was übernommen wird

Alle Tabellen, die auch der Vollexport enthält – vollständige Feld- und Referenzliste in
[ARCHIVFORMAT.md, Abschnitt „Tabellen“](ARCHIVFORMAT.md#tabellen). Dazu jede Datei unverändert
(Rechnungs-PDFs, XRechnungen, invoiz-Originale, Belege, Logo, Unterschrift). Schlüssel bleiben
erhalten, Rechnungsnummern und Nummernkreise also auch.

## Was bewusst nicht übernommen wird

| Daten | Grund |
| --- | --- |
| Zugänge (`nutzer`), Sitzungen, Anmeldevorgänge, vertraute Geräte, Einladungen, Passwort-Links | Die Desktop-App hat keine Anmeldung |
| Anmelde-, Fehler- und Ereignisprotokolle | Betriebsprotokolle der Server-Instanz, keine Geschäftsdaten |
| Push-Abos und Benachrichtigungen | gehören zu Geräten und Schlüsseln der Server-Instanz; die Desktop-App erzeugt fällige Benachrichtigungen neu |
| Instanz-Einstellungen (Registrierung, SMTP, Tailscale/Cloudflare) | Serverbetrieb |
| Sicherungen und Update-Protokolle des Servers | bleiben auf dem Server |

Der Verlauf (`aktivitaeten`) wird übernommen; der Bezug auf einen Zugang wird auf die Person der
Desktop-App gesetzt.

## Ablauf und Garantien

1. **Die Quelle bleibt unverändert.** Gelesen wird nur eine Kopie der Datenbank (auch der
   WAL-Index wird nicht angefasst); Dateien werden nur gelesen. Sie bleibt der Wiederanlaufpunkt.
2. **Prüfen vor dem Übernehmen:** Format, Schemastand, Firmen, Zahl der Kunden und Rechnungen.
3. **Alles oder nichts:** Der Import läuft in einer Transaktion. Vor dem Festschreiben vergleicht
   Rechenschaft die Kennzahlen der Quelle mit denen der Desktop-App: Zeilen je Tabelle,
   Prüfsummen aller Dateien, offene Posten, EÜR-Ergebnis und DATEV-Buchungen je Jahr. Weicht
   etwas ab, oder bricht der Vorgang ab (Fehler, Absturz, Stromausfall), bleibt die Desktop-App
   leer. Schon geschriebene Dateien ohne Datensatz räumt das tägliche Aufräumen weg; die
   unverschlüsselte Arbeitskopie wird beim nächsten Start gelöscht.
4. **Keine Duplikate:** Die Übernahme ist nur in eine leere Desktop-App möglich. Ein zweiter
   Versuch wird abgelehnt.
5. **Danach verschlüsselt:** Datenbank und Dateien liegen in der Desktop-App verschlüsselt vor
   (ADR 0006, ADR 0008).

## Anleitung (Server-Version → Desktop)

1. Auf dem Server die App anhalten: `docker compose stop`.
2. Den Datenordner (mit `rechenschaft.db` und `dateien/`) auf den neuen Rechner kopieren.
3. Desktop-App installieren, einrichten, auf der Willkommensseite „Von der bisherigen
   Rechenschaft übernehmen“ wählen und den kopierten Ordner auswählen.
4. Nach der Übernahme stichprobenartig prüfen: letzte Rechnung, offene Posten, EÜR des laufenden
   Jahres. Den Server erst stilllegen, wenn alles passt – bis dahin bleibt er unverändert.

## Tests

- `src/lib/server/uebernahme.spec.ts`: Übernahme mit Abgleich, Quelle unverändert, kein zweites
  Mal, beschädigtes Original, fehlende/verschlüsselte/neuere Quellen.
- `desktop/werkzeug/uebernahme.mjs`: Ende zu Ende im Programm – leere App, Einrichtung,
  Übernahme eines Datenordners der Server-Version, Dateien verschlüsselt, Quelle unverändert.
- `src/lib/server/archivformat.spec.ts`: Feldliste in ARCHIVFORMAT.md passt zum Schema.
