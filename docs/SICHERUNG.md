# Datensicherung und Wiederherstellung

Rechenschaft sichert mit [restic](https://restic.net) in Ordner, S3-kompatible Speicher und
SFTP-Server (ADR 0003, ADR 0012). Diese Seite beschreibt, was gesichert wird, wie die App es nutzt
und wie du **auch ohne Rechenschaft** an deine Daten kommst.

## Was gesichert wird

Jeder Lauf erzeugt eine **Generation** aus zwei restic-Schnappschüssen mit demselben Tag
`gen:<kennung>`:

| Schnappschuss | Tag | Inhalt |
| --- | --- | --- |
| Datenstand | `daten` | `rechenschaft.db` (verschlüsselt mit dem Datenschlüssel), `dateien/…` (Belege, PDFs, XML, verschlüsselt), `manifest.json`, ggf. `passwort.json` |
| Export | `export` | `Rechenschaft_Export.zip` – alle Daten in offenen Formaten (CSV, PDF, XML), siehe [ARCHIVFORMAT.md](ARCHIVFORMAT.md) |

restic verschlüsselt beides zusätzlich mit dem **Sicherungspasswort**. Der Export liegt nur im
Archiv, nie als Klartext-Datei auf dem Rechner.

`manifest.json` des Datenstands enthält Generation, Zeitpunkt, App-Version, Schemastand, einen
Prüfwert des Datenschlüssels, die Liste der Ablagedateien mit Größe und SHA-256 und die Kennzahlen
(offene Posten, EÜR- und DATEV-Summen). Damit prüft die App einen Stand vor jeder Wiederherstellung
und bei der monatlichen Probe.

Aufbewahrung: täglich 30, wöchentlich 12, monatlich 24, jährlich 11 Stände (über zehn Jahre).

## Notfallblatt

Unter **Einstellungen → Datensicherung** gibt es das Notfallblatt als PDF. Darauf stehen:

1. das **Sicherungspasswort** (öffnet die restic-Archive),
2. der **Wiederherstellungsschlüssel** (der Datenschlüssel, öffnet Datenbank und Belege) mit
   Prüfwert,
3. die Ziele, bei S3 mit Zugangsdaten.

Ausdrucken, getrennt vom Rechner aufbewahren, die PDF-Datei löschen. In der Desktop-App lassen sich
Rechnungen erst abschließen, wenn das Blatt bestätigt ist. Ändern sich Passwort oder Schlüssel,
muss ein neues Blatt bestätigt werden.

## Wiederherstellen mit Rechenschaft

Auf dem neuen Rechner Rechenschaft installieren und beim ersten Start
**„Aus einer Sicherung wiederherstellen“** wählen:

1. Ziel angeben (Ordner wählen, S3-Zugang eintragen oder für SFTP einen neuen Schlüssel erzeugen
   und beim Anbieter hinterlegen).
2. Sicherungspasswort und Wiederherstellungsschlüssel vom Notfallblatt abtippen.
3. Stand wählen (Standard: der neueste). Die App packt ihn aus und prüft ihn: Schlüssel,
   Datenbank, jede Datei und die Kennzahlen.
4. Rechenschaft startet neu und übernimmt den Stand. Der vorherige (leere) Bestand bleibt unter
   `vor-wiederherstellung-<zeit>/` im Datenordner liegen.

Der Wiederherstellungsschlüssel liegt danach im Schlüsselbund des neuen Rechners. Ein
Anwendungspasswort kannst du anschließend wieder setzen.

## Wiederherstellen ohne Rechenschaft

Du brauchst das Programm restic (restic.net) und das Notfallblatt.

**Alle Daten in offenen Formaten** (empfohlen):

```sh
restic -r <Adresse des Ziels> restore latest --tag export --target .
```

Für ein S3-Ziel vorher `AWS_ACCESS_KEY_ID` und `AWS_SECRET_ACCESS_KEY` setzen; die Adresse steht auf
dem Notfallblatt (z. B. `s3:https://…/bucket/rechenschaft`). restic fragt nach dem
Sicherungspasswort. Die Datei `Rechenschaft_Export.zip` enthält alle Rechnungen (PDF, XRechnung),
Belege und Buchungsdaten (CSV); ihr Aufbau steht in [ARCHIVFORMAT.md](ARCHIVFORMAT.md).

**Den verschlüsselten Datenstand** (für Fachleute):

```sh
restic -r <Adresse> restore latest --tag daten --target stand
```

`stand/rechenschaft.db` ist eine mit [SQLite3 Multiple Ciphers](https://utelle.github.io/SQLite3MultipleCiphers/)
(Standardverfahren ChaCha20-Poly1305) verschlüsselte SQLite-Datenbank; der Schlüssel ist der
Wiederherstellungsschlüssel als Text in Kleinbuchstaben ohne Leerzeichen (`PRAGMA key = '…'`). Die
Dateien unter `stand/dateien/` beginnen mit der Kennung `RSDATEI1`, gefolgt von 12 Byte IV, 16 Byte
GCM-Tag und den mit AES-256-GCM verschlüsselten Daten; der Schlüssel ist
`HKDF-SHA256(Wiederherstellungsschlüssel, Salz leer, Info "rechenschaft-dateien-v1", 32 Byte)`,
zusätzliche Daten (AAD) die Kennung. Für den Alltag genügt der Export.

## Monatliche Probe

Einmal im Monat (und auf Knopfdruck) prüft die App ein Ziel: `restic check` mit einer Stichprobe der
Daten, dann packt sie den neuesten Datenstand testweise aus und prüft Schlüssel, Datenbank, alle
Dateien und Kennzahlen sowie das Vorhandensein des Exports. Die Ampel wird gelb, wenn die letzte
erfolgreiche Probe älter als 45 Tage ist.

## Entwicklung

restic wird nicht ins Repo eingecheckt. `node desktop/restic-laden.mjs` (läuft auch in
`npm run vorbereiten`) lädt die in `desktop/restic.json` festgelegte Version und prüft die
SHA-256. Ende-zu-Ende-Prüfung: `node desktop/werkzeug/sicherung.mjs`.
