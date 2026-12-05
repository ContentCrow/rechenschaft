# Änderungen

Versionen nach dem Muster `HAUPT.NEBEN.FEHLER`, Vorabversionen mit `-alpha.N` bzw. `-beta.N`.

## 0.1.0-alpha.1 – erste Vorabversion

- Pakete für Windows, macOS (Apple-Chip und Intel, Vorschau) und Linux (AppImage, .deb), gebaut in
  GitHub Actions, mit Prüfsummen und Herkunftsnachweis
- Erste Desktop-Fassung (Electron) für Windows, macOS und Linux: läuft lokal ohne offenen Port, ohne
  Anmeldung und ohne Konto
- Datenbank und abgelegte Dateien verschlüsselt; Schlüssel im Schlüsselbund des Systems oder hinter
  einem Anwendungspasswort mit Wiederherstellungscode; optionale Sperre nach Leerlauf
- Rechnungsabschluss in einem Schritt: Nummer und E-Rechnung entstehen gemeinsam, ein Abbruch hinterlässt
  keine halbe Rechnung
- Umzug aus der bisherigen Server-Version mit Abgleich von Rechnungen, Belegen, offenen Posten, EÜR und
  DATEV; Vollexport Version 2 mit Prüfsummen und Kennzahlen
- Updates über GitHub-Releases mit den Kanälen „Stabil“ und „Beta“ (Einstellungen → Updates). Bis
  die Pakete signiert sind, meldet die App neue Versionen nur und verlinkt die Download-Seite
- Systembenachrichtigungen statt Web-Push
- Datensicherung mit restic (mitgeliefert) in Ordner, S3 oder SFTP: täglich, vor dem Beenden und
  auf Knopfdruck; Datenstand und Export in offenen Formaten als eine Generation; Aufbewahrung über
  zehn Jahre; monatliche Wiederherstellungsprobe; Ampel und Benachrichtigung bei Fehlern. Fehlt eine
  Datei in der Ablage, wird der Rest trotzdem gesichert und die Ampel zeigt den Mangel; volles Ziel und
  Zeitüberschreitung werden als solche gemeldet
- Notfallblatt (PDF) mit Sicherungspasswort und Wiederherstellungsschlüssel – Rechnungen lassen
  sich erst nach der Bestätigung abschließen
- „Aus einer Sicherung wiederherstellen“ beim ersten Start auf einem neuen Rechner
- Hochgeladene Importdateien liegen verschlüsselt im Zwischenspeicher; der Vollexport wird als Strom
  erzeugt; ein v2-Export mit unvollständigem Manifest wird abgelehnt
- „Fehler melden“ und „Funktion vorschlagen“ in der Seitenleiste: Meldung an das Projekt mit
  Fehlerprotokoll und Systemdaten (abwählbar, mit Vorschau), persönliche Angaben werden vorher ersetzt;
  offline als Datei zum Selbstversenden
- Import-Dateien (ZIP, Excel, Word) werden vor dem Entpacken auf Größe und Kompression geprüft
- Sicherheit: strikte Content-Security-Policy, externe Links nur http(s)/mailto, eine Instanz je
  Profil, Sperre nach Leerlauf verdeckt alle Fenster, Dateiablage mit neutralen Namen und strenger
  Pfadprüfung, hochgeladene Importdateien werden nach dem Import und beim Start gelöscht
- Integrität: keine Rücknahme während der PDF-Erzeugung, PDF nur zur selben Abschlussfassung;
  eine ältere Version öffnet keinen Bestand einer neueren; veränderte Belege werden sichtbar
  abgelehnt
