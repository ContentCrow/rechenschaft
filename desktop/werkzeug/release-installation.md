## Installation

> Die Pakete sind noch nicht mit einem Zertifikat signiert. Windows und macOS warnen deshalb beim
> ersten Start. Die App installiert keine Updates selbst, sie meldet neue Versionen nur.

**Windows 10 und 11:** `Rechenschaft-{version}-windows-x64-setup.exe` herunterladen und starten.
Erscheint „Der Computer wurde durch Windows geschützt“, auf *Weitere Informationen* und dann
*Trotzdem ausführen* klicken.

**macOS (Vorschau):** Für Apple-Chips (M1 und neuer) `Rechenschaft-{version}-macos-arm64.dmg`, für
Intel-Macs `Rechenschaft-{version}-macos-x64.dmg`. Rechenschaft in den Ordner *Programme* ziehen und
starten. Blockiert macOS das Öffnen: *Systemeinstellungen → Datenschutz & Sicherheit*, ganz unten
bei Rechenschaft auf *Dennoch öffnen* klicken.

**Linux:** `Rechenschaft-{version}-linux-x86_64.AppImage` ausführbar machen und starten, oder unter
Debian und Ubuntu `sudo apt install ./rechenschaft_{version}_amd64.deb`.

## Herkunft prüfen

Alle Pakete entstehen in GitHub Actions aus dem Quellcode dieses Tags. Prüfsumme und
Herkunftsnachweis lassen sich nachprüfen:

```sh
sha256sum --check --ignore-missing SHA256SUMS
gh attestation verify <Datei> --repo ContentCrow/rechenschaft
```

[Code signing policy](https://rechenschaft.org/code-signing/) · [Datenschutz](https://rechenschaft.org/datenschutz/)
