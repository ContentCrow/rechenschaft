# 0011 – Updates bis zur Signatur nur melden

Status: angenommen · Datum: 2026-11-23 · Ersetzt in einem Punkt [ADR 0009](0009-updates.md): automatischer
Download und Installation beim Beenden

## Kontext

ADR 0009 lädt Updates im Hintergrund und installiert sie beim Beenden. Die Pakete sind bis zur
Freigabe-Pipeline (S6) unsigniert. electron-updater prüft dann nur die SHA-512 aus `latest.yml`,
und die stammt aus derselben Quelle wie der Installer. Ohne `publisherName` überspringt der
NSIS-Updater die Herausgeberprüfung. Wer den Release-Kanal kontrolliert (gestohlenes Token,
kompromittierte CI), könnte Installer und Prüfsumme gemeinsam austauschen. Die App würde den
Installer dann auf allen Rechnern beim nächsten Beenden ausführen. Zwei unabhängige Prüfberichte
(23.11.2026) haben das als Vorrangbefund genannt. Für die erste macOS-Vorschau und `.deb` sah der
Plan ohnehin manuelle Updates vor.

## Entscheidung

- Die App **sucht** weiter nach Updates (kurz nach dem Start, dann alle sechs Stunden, Kanäle
  stabil/beta) und **meldet** eine neue Version: als Systembenachrichtigung und unter
  Einstellungen → Updates, mit einem Link zur Download-Seite des Releases auf GitHub.
- Sie lädt und installiert **nichts selbst** (`autoDownload` und `autoInstallOnAppQuit` aus,
  Schalter `AUTOMATISCH_INSTALLIEREN` in `desktop/aktualisierung.mjs`). Den Installer startet die
  Person selbst. Windows zeigt dabei SmartScreen, und die Person sieht, was sie ausführt.
- Ein Kanalwechsel verwirft eine im alten Kanal gefundene Version.
- Wieder eingeschaltet wird die automatische Installation erst, wenn die Pakete signiert sind und
  die App die Herkunft unabhängig vom Release-Hosting prüft. Dafür braucht es eine Signaturprüfung
  gegen einen in die App eingebauten Schlüssel bzw. `publisherName` bei Windows. Vorher legt ein
  neues ADR den Übergang von unsignierten Installationen fest. Die Testmatrix umfasst Upgrade,
  fehlende oder falsche Signatur, falschen Herausgeber, Kanalwechsel während des Downloads und
  Abbruch.

## Ergänzung vom 20.12.2026

- Die Update-Suche hat drei Zustände: an, aus und **noch nicht entschieden**. Ohne Entscheidung fragt
  die App nicht bei GitHub an. Gefragt wird in der Einrichtung und, bei vorhandenem Bestand, einmal
  nach dem Start.
- Vorabversionen (`-alpha.N`, `-beta.N`) kennzeichnet der Release-Ablauf auf GitHub als solche. Im
  Kanal „Stabil“ sortiert die App sie zusätzlich selbst aus. Gibt es noch keine stabile Version, sagt
  sie das. Wer eine Vorabversion nutzt und keinen Kanal gewählt hat, bekommt Vorabversionen gemeldet.
- Jede Version wird je Kanal nur einmal gemeldet, auch über einen Neustart hinweg.

## Betrachtete Alternativen

- **Weiter automatisch, Signatur später:** Das ist bequemer, macht aber den Release-Kanal zum
  einzigen Vertrauensanker. Ausgerechnet in der Phase, in der noch kein Herkunftsnachweis
  existiert, wäre das zu riskant.
- **Gar keine Update-Prüfung:** Sicherheitskorrekturen und neue Regelstände (XRechnung) blieben
  unbemerkt.

## Folgen

- Updates brauchen einen Schritt mehr: Die Person lädt den Installer und startet ihn selbst. Die
  Daten bleiben dabei erhalten. Vor einer Migration legt die App eine Kopie an, und eine ältere
  Version öffnet einen neueren Bestand nicht.
- Die Update-Abfrage selbst bleibt. GitHub sieht IP-Adresse und App-Version. electron-updater
  6.8.12 schickt dabei eine zufällige, dauerhafte Staging-Kennung mit. Das ist keine
  Nutzungstelemetrie, gehört aber in die Netzverkehrsprüfung (S6) und in die Beschreibung des
  Updaters.
