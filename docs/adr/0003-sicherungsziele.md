# 0003 – Sicherung mit restic auf Ordner, SFTP und S3

Status: angenommen · Datum: 2026-11-22

## Kontext

Die Desktop-App hält alle Daten lokal. Rechnungen und Belege müssen acht bis zehn Jahre verfügbar
bleiben, auch wenn der Rechner verloren geht oder Daten versehentlich gelöscht werden. Die Sicherung
muss deshalb in einem anderen Ausfallbereich liegen, verschlüsselt sein und sich unabhängig von der
App wiederherstellen lassen. Sie soll ohne eigene Server und ohne OAuth-App-Registrierungen beim
Projekt auskommen, weil diese dauerhafte Pflege verlangen.

## Entscheidung

- Gesichert wird mit **restic** (im restic-Format, verschlüsselt, dedupliziert, komprimiert). restic
  wird mit der App ausgeliefert.
- Ziele in 1.0:
  - **Ordner:** externe Festplatte, NAS-Freigabe oder der Ordner eines Sync-Clients (Nextcloud,
    OneDrive, iCloud Drive, Dropbox, Syncthing)
  - **SFTP:** z. B. Hetzner Storage Box, NAS
  - **S3-kompatibel:** z. B. Backblaze B2, Hetzner Object Storage, MinIO
- Gesichert wird ein konsistenter Datenbank-Schnappschuss (SQLite Online Backup) mit Manifest der
  Belege, täglich und beim Beenden, verpasste Läufe werden nachgeholt.
- Die Wiederherstellung braucht nur Sicherung und **Notfallblatt**, keinen alten Schlüsselbund. Eine
  Anleitung beschreibt das auch mit dem normalen `restic`-Programm.

## Betrachtete Alternativen

- **WebDAV direkt** (GMX/WEB.DE, MagentaCLOUD, HiDrive): bräuchte rclone als zusätzliches Programm
  (ca. 60 MB) und mehr Tests. Kommt nach 1.0, wenn Bedarf besteht.
- **OAuth-Anbieter (Dropbox, Google Drive, OneDrive) direkt:** verlangt registrierte Apps,
  Prüfverfahren und Token-Pflege durch das Projekt. Über den Sync-Client-Ordner sind diese Dienste
  trotzdem nutzbar.
- **rustic** (Rust-Bibliothek im restic-Format): passt zu einer reinen Rust-Hülle. Für den Node-Kern
  ist das bewährte restic-Programm einfacher.
- **Eigenes Format:** nicht ohne die App lesbar, widerspricht dem Grundsatz offener Formate.

## Folgen

- Laien nutzen ihren vorhandenen Cloud-Ordner, ohne dass das Projekt Konten bei Cloud-Anbietern
  pflegen muss.
- Die App warnt, wenn Ziel und Daten auf demselben Laufwerk liegen.
- Veraltete restic-Sperren werden vor jedem Lauf automatisch entfernt (`restic unlock`).
- Zielwerte: höchstens 24 Stunden Datenverlust, Wiederherstellung auf frischem Rechner unter einer
  Stunde.
