# Änderungen

Versionen nach dem Muster `HAUPT.NEBEN.FEHLER`, Vorabversionen mit `-alpha.N` bzw. `-beta.N`.

## 0.1.0-alpha.3 – Paket für macOS 12

- Eigenes Paket für Intel-Macs, die bei macOS 12 stehen bleiben. Es enthält eine ältere Browser-Basis
  (Electron 43); alle anderen Mac-Pakete brauchen macOS 13 oder neuer
- Die App sagt auf macOS 12, wenn es eine neue Version dafür nicht mehr gibt
- App-Sperre verbirgt auf dem Mac auch minimierte Fenster und Belege, die ohne Hauptfenster offen sind.
  Fenster lassen sich während der Sperre nicht mehr von außen zurückholen
- Mac: „Zurück“ bei der Sicherung vor dem Beenden zeigt zuverlässig die offenen Fenster
- Rechnungsimport: PDFs, deren Schrift in Wortstücken gespeichert ist (z. B. auf einem Mac erstellt),
  werden richtig gelesen
- Die Installationshinweise nennen die nötige macOS-Version und einen Weg, die Herkunft ohne
  GitHub-Befehlszeile zu prüfen

## 0.1.0-alpha.2 – Sicherung, Übergabe an die Steuerberatung, Feinschliff

**Geld und Übergabe**

- Zahlungen: Ein doppelter Klick oder eine wiederholte Anfrage bucht nicht mehr zweimal. Ein Betrag
  über dem offenen Rest und eine gleiche Zahlung am selben Tag werden vorher nachgefragt
- DATEV: Erlöse nach Steuersatz getrennt (19 %, 7 %, steuerfrei), auch bei Teilzahlungen;
  Vorsteuerschlüssel bei Anlagen; Belegnummern von Anlagen und Finanzierungen stehen im
  Belegverzeichnis; Belege früherer Jahre werden mitgegeben, wenn die Zahlung ins Berichtsjahr fällt
- Neue Seite „Übergabe an die Steuerberatung“: Umfang, fehlende Belege mit Links und offene Fragen vor
  dem Download
- E-Rechnungen: Zeichenreferenzen wie `&#252;` werden beim Einlesen aufgelöst

**Datensicherung**

- Datenstand und Export einer Sicherung stammen aus derselben eingefrorenen Kopie; der Export wird aus
  dem Archiv zurückgelesen und geprüft
- Ampel je Ziel. Eine fehlgeschlagene Probe macht rot, wird gemeldet und blockiert andere Ziele nicht
- Wiederherstellung übersteht Stromausfall und Absturz an jeder Stelle: Die App setzt fort oder kehrt
  zum vorherigen Bestand zurück
- Fehlt das Archiv am Ziel (Laufwerk nicht angeschlossen, Ordner verschoben), meldet die App das, statt
  stillschweigend ein neues, leeres anzulegen
- Scheitert die Sicherung vor dem Beenden, fragt die App, statt sich einfach zu schließen
- Offene Posten und Summen liegen nicht mehr unverschlüsselt im Arbeitsordner der Sicherung

**Updates und Rückmeldung**

- Die App sucht erst nach Updates, wenn du dich dafür entschieden hast; jede Version wird nur einmal
  gemeldet; im Kanal „Stabil“ erscheinen keine Vorabversionen
- „Fehler melden“ zeigt auch deinen eigenen Text so, wie er gesendet wird
- Einstellungen → Updates nennt den Build des installierten Pakets

**Bedienung**

- Übersicht beginnt mit offenen Beträgen, Datensicherung und den häufigsten Aktionen
- Rechnungsseite: Zahlungen und Verlauf haben genug Platz; „Entwurf löschen“ liegt im Menü
- Listen, Rechnungs- und Angebotsseiten sowie der Rechnungseditor passen auch in schmale Fenster; Titel
  und Aktionen in der Kopfzeile überlagern sich nicht mehr
- Alle Eingabefelder haben Namen für Vorleseprogramme; die Auswahlliste sagt den markierten Eintrag an
- EÜR: benannte Exporte in einem Menü statt einer Reihe von Symbolen

**Technik**

- Bibliotheken mit bekannten Sicherheitslücken aktualisiert (XML-Parser, Update-Prüfung, Bauwerkzeuge)
- Release-Ablauf: Vorabversionen werden als solche gekennzeichnet, die Pakete auf Vollständigkeit,
  Format, Größe und Prüfsumme geprüft; unter Windows laufen die Abnahmen vor dem Release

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
