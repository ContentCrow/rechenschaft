## Vor der Installation

> Die Pakete sind noch nicht mit einem Zertifikat signiert. Windows und macOS können den Herausgeber
> deshalb nicht prüfen und warnen beim ersten Start. Wenn du damit nicht umgehen möchtest, warte auf
> eine signierte Version. Zum Ausprobieren reichen die Beispieldaten.

**Erst die Herkunft prüfen, dann installieren.** Alle Pakete entstehen in GitHub Actions aus dem
Quellcode dieses Tags. Den Nachweis prüft die
[GitHub-Befehlszeile](https://cli.github.com/) (Windows, macOS, Linux):

```sh
gh attestation verify <Datei> --repo ContentCrow/rechenschaft \
  --source-ref refs/tags/v{version} \
  --signer-workflow ContentCrow/rechenschaft/.github/workflows/release.yml
```

(In der Windows-PowerShell alles in eine Zeile schreiben, ohne die Schrägstriche am Zeilenende.)

**Ohne Befehlszeile** – auch für macOS 12, wo die aktuelle GitHub-Befehlszeile nicht mehr läuft: Unter
[Attestations](https://github.com/ContentCrow/rechenschaft/attestations) den Eintrag öffnen, der
`release.yml` und `refs/tags/v{version}` nennt. Dort steht zu jeder Datei der SHA-256-Wert. Er muss mit
dem übereinstimmen, den dein Rechner für die heruntergeladene Datei berechnet:

```sh
Get-FileHash <Datei>     # Windows (PowerShell)
shasum -a 256 <Datei>    # macOS
sha256sum <Datei>        # Linux
```

Die Datei `SHA256SUMS` in diesem Release erkennt nur Übertragungsfehler. Sie ist kein Herkunftsnachweis.

Schlägt die Prüfung fehl: nicht installieren und bitte an info@rechenschaft.org melden.

## Installation

**Windows 10 und 11:** `Rechenschaft-{version}-windows-x64-setup.exe` starten. Erscheint „Der
Computer wurde durch Windows geschützt“, auf *Weitere Informationen* und dann *Trotzdem ausführen*
klicken.

**macOS ab Version 13 (Vorschau):** Für Apple-Chips (M1 und neuer)
`Rechenschaft-{version}-macos-arm64.dmg`, für Intel-Macs `Rechenschaft-{version}-macos-x64.dmg`.
Rechenschaft in den Ordner *Programme* ziehen und
starten. Blockiert macOS das Öffnen: *Systemeinstellungen → Datenschutz & Sicherheit*, ganz unten
bei Rechenschaft auf *Dennoch öffnen* klicken.

**macOS 12 (Vorschau):** Nur für Intel-Macs, die kein neueres macOS bekommen:
`Rechenschaft-{version}-macos12-x64.dmg`. Die Installation läuft gleich, unter macOS 12 heißt der Weg
*Systemeinstellungen → Sicherheit → Dennoch öffnen*. Dieses Paket enthält eine ältere Browser-Basis
(Electron 43), für die es voraussichtlich ab Januar 2027 keine Sicherheitskorrekturen mehr gibt. Wenn dein
Mac macOS 13 oder neuer unterstützt, aktualisiere ihn und nimm das normale Paket.

**Linux:** `Rechenschaft-{version}-linux-x86_64.AppImage` ausführbar machen und starten, oder unter
Debian und Ubuntu `sudo apt install ./rechenschaft_{version}_amd64.deb`.

Rechenschaft installiert keine Updates selbst. Neue Versionen meldet die App, wenn du die
Update-Suche einschaltest. Deine Daten bleiben beim Überinstallieren erhalten.

[Datenschutz](https://rechenschaft.org/datenschutz/)
