# 0009 – Updates über GitHub-Releases

Status: angenommen, Download und Installation ersetzt durch [0011](0011-updates-bis-zur-signatur-nur-melden.md) · Datum: 2026-11-23

## Kontext

Die Desktop-App muss Fehlerkorrekturen und neue Regelstände (XRechnung) zuverlässig erhalten, ohne
dass Nutzerinnen und Nutzer Installer selbst herunterladen. Gleichzeitig soll es keine eigene
Server-Infrastruktur und keine Telemetrie geben. Wer neue Funktionen früher testen möchte, braucht
einen Beta-Kanal.

## Entscheidung

- **electron-updater** (MIT) mit dem GitHub-Provider: Releases im öffentlichen Repo
  `ContentCrow/rechenschaft`, `latest.yml`/`beta.yml` mit SHA-512 je Datei
  (`generateUpdatesFilesForAllChannels`). Code: `desktop/aktualisierung.mjs`.
- Kanäle **stabil** (Standard) und **beta**, wählbar unter Einstellungen → Updates und gespeichert
  in `daten/desktop.json`. Kein Rückbau: Von „beta“ zurück auf „stabil“ geht es mit der nächsten
  stabilen Version.
- Suche kurz nach dem Start und dann alle sechs Stunden, Download im Hintergrund, Installation beim
  Beenden oder über „Jetzt neu starten“. Nur im installierten Programm; im Entwicklungsstart und mit
  `RECHENSCHAFT_KEINE_UPDATES=1` aus.
- Die Anfrage an GitHub enthält keine Kennung der Installation; GitHub sieht IP-Adresse und
  App-Version (Datenschutzerklärung).
- Abhängigkeit `argparse` (über `js-yaml`) steht unter Python-2.0 (PSF), freizügig und
  MPL-verträglich; die Positivliste wurde dafür ergänzt. `npm run lizenzen` prüft jetzt auch
  `desktop/`.

## Betrachtete Alternativen

- **Eigener Update-Server oder update.electronjs.org:** zusätzliche Infrastruktur bzw. Abhängigkeit
  von einem Dienst, der nur Windows/macOS unterstützt.
- **Nur Hinweis auf neue Version:** einfacher, aber Updates würden erfahrungsgemäß ausgelassen –
  bei steuerlichen Regelständen ein Risiko.

## Folgen

- Solange die Pakete unsigniert sind, schützt nur die HTTPS-Verbindung zu GitHub und die Prüfsumme
  aus `latest.yml` (die aus derselben Quelle stammt). Signierte Pakete, gepinnte Actions und
  Herkunftsnachweis kommen mit der Freigabe-Pipeline (Plan 8.4, S6). macOS installiert Updates
  erst mit signierten Paketen; bis dahin meldet die App dort einen Fehler.
- Ein echtes Update ist erst mit dem ersten Release im öffentlichen Repo prüfbar. Getestet sind
  bisher Brücke, Version und Kanalwahl (`desktop/werkzeug/abnahme.mjs`).
- Vorabversionen `-alpha.N` erhalten nur Nutzer, die sie selbst installieren; der Beta-Kanal
  beginnt mit `-beta.N`.
