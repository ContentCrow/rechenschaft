# 0012 – Sicherung als Generation, Notfallblatt und Wiederherstellung

Status: angenommen · Datum: 2026-11-24 · Ergänzt [ADR 0003](0003-sicherungsziele.md)

## Kontext

ADR 0003 legt restic und die Ziele fest. Offen blieben: was genau eine Sicherung ausmacht, wie sie
sich ohne alten Schlüsselbund wiederherstellen lässt und wie ein Stand vor Gebrauch geprüft wird.
Die Prüfberichte vom 23.11.2026 verlangen, dass Datenbank, Dateibestand und Schlüssel eine
Generation bilden, dass eine Sicherung erst nach Prüfung zählt und dass das Notfallblatt vor dem
ersten Abschluss bestätigt wird.

## Entscheidung

- **restic 0.19.1**, je Plattform beim Paketbau geladen. Version und SHA-256 stehen fest in
  `desktop/restic.json`, die Prüfsummen wurden vorher mit der GPG-Signatur der restic-Maintainer
  bestätigt. Neue Versionen erst nach einer Wartezeit und erneuter Signaturprüfung.
- **Generation:** Schnappschuss in `daten/sicherung-stand/`:
  - Datenbank per `VACUUM INTO` (konsistent, bleibt verschlüsselt, `integrity_check`)
  - Ablage per Hardlink (ohne Kopie; eine danach gelöschte Datei bleibt in dieser Generation)
  - Manifest mit Schemastand, Prüfwert des Schlüssels (HMAC), Dateiliste mit SHA-256 und
    Kennzahlen

  Der Vollexport in offenen Formaten geht über stdin an restic. Ein ZIP-Strom hält dabei nur eine
  Datei im Speicher, Klartext entsteht nicht auf der Platte. Beide Schnappschüsse tragen
  `gen:<kennung>`.
- **Ein Sicherungspasswort** für alle Ziele, zufällig (150 Bit), in der verschlüsselten Datenbank.
  Zugangsdaten der Ziele liegen ebenfalls dort, SFTP-Schlüssel nur während des Laufs als Datei.
- **Notfallblatt** mit Sicherungspasswort und Datenschlüssel samt Prüfwert. Bestätigt wird eine
  Fassung (Hash beider Werte). Ohne bestätigte Fassung schließt die Desktop-App keine Rechnung ab.
- **Wiederherstellung** nur auf einem frischen Rechner (vor der Einrichtung):
  1. Stand in `wiederherstellung-stand/` auspacken und mit dem Schlüssel vom Blatt prüfen:
     Schlüssel, Schema, Datenbank, jede Datei, Kennzahlen.
  2. Den Schlüssel über `safeStorage` ablegen und neu starten.
  3. Die Hülle tauscht den Stand ein, bevor die Datenbank geöffnet wird. Der bisherige Bestand
     wandert in einen Ordner. Die Passwortdatei aus der Sicherung wird nicht übernommen, der
     Schlüssel liegt danach im Schlüsselbund des neuen Rechners.
- **Probe** monatlich und auf Knopfdruck: `restic check --read-data-subset=5%`, dann den neuesten
  Stand auspacken und wie bei der Wiederherstellung prüfen, dazu das Vorhandensein des Exports.
- **Zeitplan:** täglich je Ziel, nach Fehlschlag frühestens nach einer Stunde erneut. Vor dem
  Beenden wird gesichert, wenn die letzte Sicherung älter als eine Stunde ist, mit Fortschritt und
  Abbruchknopf, höchstens 15 Minuten. `forget --prune` läuft höchstens wöchentlich.

## Betrachtete Alternativen

- **Nur den verschlüsselten Datenstand sichern:** Das wäre schlanker, aber ohne die App kaum
  lesbar. Mit dem Export kommt man über `restic restore` an alle Daten in offenen Formaten.
- **SQLite Online Backup (`db.backup()`):** öffnet die Zieldatei ohne Schlüssel und schreibt
  Klartext. `VACUUM INTO` hält die Verschlüsselung.
- **Ablage kopieren:** Das kostet Platz und Zeit. Hardlinks genügen, weil Ablagedateien nie
  überschrieben werden.
- **Wiederherstellung im laufenden Betrieb tauschen:** Die Datenbank ist geöffnet, und der Schlüssel
  ist ein anderer. Ein Neustart mit Eintausch vor dem Öffnen ist einfacher und sicherer.

## Folgen

- Der Installer wird um etwa 8 MB größer.
- Mit Notfallblatt und Archiv lassen sich die Daten auf jedem Rechner wiederherstellen, ohne alten
  Schlüsselbund. Wer beides hat, kann alles lesen; das Blatt sagt das.
- Nicht automatisch getestet sind S3 und SFTP gegen echte Server. Offen sind Ziele nur zum Anhängen
  (rest-server `--append-only`, S3 Object Lock): Das Sichern klappt dort, das Aufräumen meldet einen
  Hinweis.
- Der Import großer Exporte liest die ZIP-Datei weiterhin ganz in den Speicher. Zwischengespeichert
  ist sie jetzt verschlüsselt (`importDatei.ts`).
