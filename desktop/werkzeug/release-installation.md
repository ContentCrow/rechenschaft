## Vor der Installation

> Die Pakete sind noch nicht mit einem Zertifikat signiert. Windows und macOS können den Herausgeber
> deshalb nicht prüfen und warnen beim ersten Start. Wenn du damit nicht umgehen möchtest, warte auf
> eine signierte Version. Zum Ausprobieren reichen die Beispieldaten.

**Erst die Herkunft prüfen, dann installieren.** Alle Pakete entstehen in GitHub Actions aus dem
Quellcode dieses Tags. Den Nachweis prüft die
[GitHub-Befehlszeile](https://cli.github.com/) (Windows, macOS, Linux):

```sh
gh attestation verify <Datei> --repo ContentCrow/rechenschaft
```

Ohne sie lässt sich wenigstens die Prüfsumme mit `SHA256SUMS` vergleichen. Das erkennt
Übertragungsfehler, ist aber kein Herkunftsnachweis:

```sh
Get-FileHash <Datei>                              # Windows (PowerShell)
shasum -a 256 <Datei>                             # macOS
sha256sum --check --ignore-missing SHA256SUMS     # Linux
```

Schlägt die Prüfung fehl: nicht installieren und bitte an info@rechenschaft.org melden.

## Installation

**Windows 10 und 11:** `Rechenschaft-{version}-windows-x64-setup.exe` starten. Erscheint „Der
Computer wurde durch Windows geschützt“, auf *Weitere Informationen* und dann *Trotzdem ausführen*
klicken.

**macOS (Vorschau):** Für Apple-Chips (M1 und neuer) `Rechenschaft-{version}-macos-arm64.dmg`, für
Intel-Macs `Rechenschaft-{version}-macos-x64.dmg`. Rechenschaft in den Ordner *Programme* ziehen und
starten. Blockiert macOS das Öffnen: *Systemeinstellungen → Datenschutz & Sicherheit*, ganz unten
bei Rechenschaft auf *Dennoch öffnen* klicken.

**Linux:** `Rechenschaft-{version}-linux-x86_64.AppImage` ausführbar machen und starten, oder unter
Debian und Ubuntu `sudo apt install ./rechenschaft_{version}_amd64.deb`.

Rechenschaft installiert keine Updates selbst. Neue Versionen meldet die App, wenn du die
Update-Suche einschaltest. Deine Daten bleiben beim Überinstallieren erhalten.

[Datenschutz](https://rechenschaft.org/datenschutz/)
