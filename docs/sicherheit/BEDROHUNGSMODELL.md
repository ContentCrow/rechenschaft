# Bedrohungsmodell (v0)

Stand: 22.11.2026 · Umfang: Desktop-App, Sicherung, QR-Upload vom Handy, Update-Weg. Der
Handy-Begleiter bekommt vor seiner Umsetzung ein eigenes Kapitel (Protokoll für Eingang und
Lagebericht).

Das Modell ist ein Arbeitsstand. Jede Maßnahme verweist auf den Sprint, der sie umsetzt, und wird mit
einem Test abgenommen. Neue Funktionen, die Daten das Gerät verlassen lassen oder Eingaben von außen
annehmen, ergänzen dieses Dokument.

## Schutzgüter

| Schutzgut | Warum wichtig |
| --- | --- |
| Geschäftsdaten (Kunden, Rechnungen, Zahlungen, Ausgaben) | personenbezogene Daten Dritter, steuerlich relevant |
| Belege und archivierte Originale (PDF, XML, Fotos) | Aufbewahrungspflicht 8–10 Jahre, dürfen sich nicht verändern |
| Integrität abgeschlossener Rechnungen und des Nummernkreises | GoBD, § 14 UStG |
| Datenschlüssel, Sicherungspasswort, Notfallblatt | wer sie hat, liest alles |
| Sicherungen | einziger Rückweg nach Geräteverlust oder Fehler |
| Update-Kanal und Signaturschlüssel | wer ihn kontrolliert, kann Code auf allen Geräten ausführen |

## Vertrauensgrenzen

```mermaid
flowchart LR
  subgraph Geraet["Rechner der Nutzerin / des Nutzers"]
    UI["Oberfläche (Renderer)<br/>ohne Node-Zugriff"] -- "app:// (kein offener Port)" --> K["App-Kern (Node)"]
    K --> DB[("Datenbank verschlüsselt<br/>Belege verschlüsselt")]
    K --> SB["OS-Schlüsselbund"]
  end
  Handy["Handy-Browser (QR-Upload)"] -- "WLAN, HTTP, Einmal-Token" --> K
  K -- "restic, verschlüsselt" --> Ziel["Sicherungsziel<br/>(Ordner, SFTP, S3)"]
  K -- "HTTPS, signierte Updates" --> GH["GitHub Releases"]
  Datei["Importdateien<br/>(ZIP, XLSX, PDF, XML)"] --> K
```

## Angreifer und Fehlerquellen

| Wer / was | Fähigkeiten | Im Modell |
| --- | --- | --- |
| Dieb eines ausgeschalteten oder gesperrten Geräts | voller Zugriff auf den Datenträger | ja |
| Speicheranbieter oder dessen Angreifer | liest und verändert die Dateien im Sicherungsziel | ja |
| Angreifer im selben WLAN | liest und verändert unverschlüsselten Verkehr, ruft lokale Dienste auf | ja |
| Präparierte Importdatei | Zip-Bombe, XML-Angriffe, eingebettete Skripte in PDF | ja |
| Angreifer auf Lieferkette oder Update-Kanal | manipulierte Abhängigkeit, kompromittiertes CI, gefälschtes Update | ja |
| Fehlbedienung, Absturz, Stromausfall | Abbruch mitten im Abschluss, Löschen, voller Datenträger | ja |
| Andere Programme oder Webseiten auf demselben Rechner | rufen lokale Ports auf, lesen Temp-Dateien | ja |
| Schadsoftware mit Rechten der Nutzerin / des Nutzers bei entsperrtem Gerät | liest alles, was die App lesen kann | **nein**, Schutz durch Betriebssystem und Virenschutz |
| Zwang oder Wissen des Passworts | | **nein** |

## Bedrohungen und Maßnahmen

| Nr. | Bedrohung | Maßnahme | Sprint |
| --- | --- | --- | --- |
| T1 | Gerät gestohlen, Datenträger ausgelesen | Datenbank (inkl. WAL) und Belege verschlüsselt, Schlüssel im OS-Schlüsselbund. Wahlweise Anwendungspasswort (scrypt, Wiederherstellungscode), ohne Schlüsseldienst (Linux) Pflicht, **nie stiller Klartext** (ADR 0006). Belege, PDFs und XML je Datei mit AES-256-GCM, Schlüssel aus dem Datenschlüssel abgeleitet (ADR 0008). Keine Temp-Dateien mit Klartext. Dateinamen in der Ablage neutral (Originalname nur in der DB). Hochgeladene Importdateien in `import-tmp/` liegen verschlüsselt (Blöcke mit AES-256-GCM) und werden nach dem Import sowie bei jedem Start gelöscht. Die Oberflächensperre deckt alle Fenster ab und zieht gezeigte Benachrichtigungen zurück | S1, S2, S3 |
| T2 | Andere Programme oder Webseiten rufen den App-Server auf | kein offener Port: Kern nur über `app://`-Protokoll erreichbar. Renderer ohne Node, `contextIsolation`, Sandbox. Strikte CSP für alle Seiten (Skripte nur aus der App mit Nonce, `object-src 'none'`), in der Abnahme geprüft. Navigation per URL-Parser auf `app://rechenschaft`, externe Ziele nur `http(s)`/`mailto` im Browser, auch für Kindfenster. Privilegierte IPC nur aus dem Hauptframe des Hauptfensters. Eine Instanz je Profil. Web-Berechtigungen (Kamera, Mikrofon, Standort, Zwischenablage lesen, Geräte) sind für alle Seiten gesperrt. Im Paket sind `ELECTRON_RUN_AS_NODE` und `NODE_OPTIONS` abgeschaltet, die App startet nur aus ihrem Archiv `app.asar` und prüft es unter Windows und macOS (Electron-Fuses in `desktop/package.json`). `--inspect` bleibt möglich, weil die Abnahme das gepackte Programm darüber steuert; wer es setzen kann, hat bereits die Rechte des Benutzerkontos | S1 |
| T3 | Speicheranbieter liest die Sicherung | restic-Verschlüsselung mit eigenem, zufälligem Passwort (150 Bit), das nur auf dem Notfallblatt und in der verschlüsselten Datenbank steht. Datenbank und Belege sind im Archiv zusätzlich mit dem Datenschlüssel verschlüsselt. Umgesetzt (ADR 0012) | S4 |
| T4 | Speicheranbieter löscht oder verändert die Sicherung, Ransomware | restic-Archiv mit Prüfsummen; monatliche Probe (`restic check` mit Stichprobe, Auspacken, Prüfung von Schlüssel, Datenbank, Dateien und Kennzahlen), Ampel mit Alter von Sicherung und Probe. Mehrere Ziele möglich. Offen: Ziele nur zum Anhängen (rest-server `--append-only`, S3 Object Lock) werden unterstützt, aber nicht eigens eingerichtet | S4 |
| T5 | Geräteverlust ohne Notfallunterlagen | Notfallblatt (Sicherungspasswort, Wiederherstellungsschlüssel mit Prüfwert, Ziele); Bestätigung vor dem ersten Rechnungsabschluss, Fassung an Passwort und Schlüssel gebunden. Wiederherstellung auf frischem Profil ohne alten Schlüsselbund automatisiert geprüft (`desktop/werkzeug/sicherung.mjs`) | S4 |
| T6 | Angreifer im WLAN fängt QR-Uploads ab oder schiebt Dateien unter | Einmal-Token mit 15 Minuten Gültigkeit, nur Bilder/PDF, Typprüfung am Inhalt, Größengrenze, Eingang erst nach Bestätigung übernehmen. **Rest-Risiko:** HTTP ohne Transportverschlüsselung im Heimnetz, in der App deutlich benannt. Dauerhafter Weg: Begleiter mit TLS und Zertifikats-Pinning | S5 |
| T7 | Präparierte Importdatei (Zip-Bombe, XXE, Skript-PDF) | Größe und Kompressionsverhältnis vor dem Entpacken prüfen, DOCTYPE-Filter für XML, pdf.js ohne `eval`, Grenzen für Zeit und Speicher, Import erst in temporäres Ziel | S2, S3 |
| T8 | Absturz mitten im Rechnungsabschluss erzeugt doppelte oder verlorene Nummern | Abschluss als wiederaufnehmbarer Vorgang mit Vorgangs-ID, nach Ausgabe keine Rücknahme mehr. Abschluss und Rücknahme prüfen in der Transaktion die betroffenen Zeilen. Während der PDF-Erzeugung ist die Rücknahme gesperrt, und das PDF wird nur zur selben Abschlussfassung archiviert. Eine Instanz je Profil | S2 |
| T9 | Fehlerhafte Migration beschädigt Daten | Schnappschuss vor jeder Migration, ältere Version startet nicht mit neuerem Schema (umgesetzt, Test in `oeffnen.spec.ts`), Umzug erst in temporäres Ziel. Archivimport schreibt nur bekannte Dateiarten innerhalb von `dateien/` und entfernt bei Ablehnung die schon geschriebenen Dateien | S3 |
| T10 | Gefälschtes oder manipuliertes Update | Bis zur Signatur meldet die App neue Versionen nur, lädt und installiert nichts selbst (ADR 0011). Danach: Updates signiert (electron-updater bzw. minisign), Windows-Signatur über SignPath, Build ohne Signier-Secrets, Signierjob mit Freigabe, Herkunftsnachweis, unveränderliche Releases | S3, S6 |
| T11 | Manipulierte Abhängigkeit | Lockfile, `npm ci`, Lizenz- und Advisory-Prüfung (`npm audit`) in der CI für App und Desktop-Paket, Actions auf Commit-SHAs gepinnt, Renovate mit Prüfung | S6 |
| T12 | Geschäftsdaten gelangen in Fehlerberichte oder Issues | Fehlerprotokoll in der verschlüsselten Datenbank, nur Fehlertext, Stack und Pfad. Senden nur auf Knopfdruck an rechenschaft.org (keine öffentlichen Issues), feste Liste der Systemangaben, Anonymisierung mit den Stammdaten der App und allgemeinen Mustern, Vorschau vor dem Senden, gesendet wird genau deren Stand (ADR 0010). Offen: Hinweise in Issue-Vorlagen | S2, S6 |
| T13 | Unbemerkte Verbindungen nach außen | keine Telemetrie. Netzverkehr des Release-Builds wird vor jedem Release beobachtet (dazu gehört die Staging-Kennung von electron-updater, ADR 0011) | S6 |
| T14 | Schlüssel geht verloren oder wird überschrieben | Ein unlesbarer `schluessel.bin` wird nur ersetzt, wenn weder Datenbank noch Ablagedateien verschlüsselt sind, und auch dann nur umbenannt statt überschrieben. Sonst verweigert die App den Start mit Erklärung. Das Notfallblatt enthält den Datenschlüssel, unabhängig vom Schlüsselbund (umgesetzt) | S3, S4 |

## Offene Fragen

- ~~Verschlüsselungsmodus und KDF~~ (S1): Standard von SQLite3 Multiple Ciphers
  (ChaCha20-Poly1305); der 256-Bit-Datenschlüssel geht als Passphrase hinein. Anwendungspasswort mit
  scrypt (128 MiB), weil Electron kein Argon2 hat (ADR 0006). Startzeit auf langsamen Zielgeräten
  noch messen.
- ~~Zusätzliche App-Sperre nach Leerlauf~~ umgesetzt (S2): nur mit Anwendungspasswort, ausdrücklich
  als Oberflächensperre benannt; Benachrichtigungen zeigen während der Sperre keinen Inhalt.
- QR-Upload: Lässt sich mit vertretbarem Aufwand HTTPS mit einem im QR hinterlegten Fingerabdruck
  umsetzen, ohne Browserwarnung?
- Externer Review: vor dem ersten öffentlichen Mehrgeräte- oder Begleiter-Protokoll einplanen.
