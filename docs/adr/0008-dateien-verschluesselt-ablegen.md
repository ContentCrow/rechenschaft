# 0008 – Dateien verschlüsselt ablegen

Status: angenommen · Datum: 2026-11-22

## Kontext

Seit ADR 0006 ist die Datenbank der Desktop-App verschlüsselt. Belege, archivierte Rechnungs-PDFs,
XRechnungen, Logo und Unterschrift lagen aber weiter im Klartext unter `daten/dateien/` – genau
die Dokumente, die bei einem gestohlenen Rechner oder einer ausgelesenen Sicherung am meisten
verraten (Bedrohungsmodell T1). Im Serverbetrieb mit Docker gibt es keinen Datenschlüssel; dort
schützt der Betreiber die Platte.

## Entscheidung

- Jede abgelegte Datei wird einzeln mit **AES-256-GCM** verschlüsselt
  (`src/lib/server/dateiKrypto.ts`). Format: Kennung `RSDATEI1` (8 Byte), IV (12 Byte, zufällig je
  Datei), Tag (16 Byte), Inhalt. Die Kennung ist zugleich zusätzliche authentifizierte Angabe (AAD).
- Der **Dateischlüssel** wird per HKDF-SHA256 aus dem Datenschlüssel abgeleitet
  (`rechenschaft-dateien-v1`). Er ändert sich also nie, auch nicht beim Ändern des
  Anwendungspassworts, und braucht keine eigene Sicherung.
- Ver- und entschlüsselt wird nur an den zwei Stellen, über die alle Dateien laufen:
  `schreibeAufPlatte` und `leseDatei` in `dateien.ts`. Angezeigt wird aus dem Speicher über den
  Protokoll-Handler, es entstehen keine Temp-Dateien.
- Prüfsummen und Größen in der Datenbank beziehen sich weiter auf den **Klartext**. Exporte
  (Vollexport, Belegexport) enthalten bewusst Klartext und sind nicht betroffen.
- **Bestand:** Beim Start verschlüsselt `verschluesseleBestand` alle noch unverschlüsselten Dateien
  unter `dateien/` und `papierkorb/`. Jede Datei wird verschlüsselt daneben geschrieben und dann
  über das Original umbenannt; Reste eines Abbruchs werden beim nächsten Start entfernt.
- **Ohne Datenschlüssel** (Docker) bleibt alles im Klartext. Gelesen werden beide Formen; eine
  verschlüsselte Datei ohne Schlüssel ergibt eine klare Fehlermeldung.

## Betrachtete Alternativen

- **Verschlüsselte Blobs in der Datenbank:** ein Ort weniger, aber die Datenbank würde mit allen
  Belegen sehr groß, und Sicherung und Vollexport müssten umgebaut werden.
- **Eigener, zufälliger Dateischlüssel:** müsste zusätzlich verpackt und gesichert werden, ohne
  Gewinn gegenüber der Ableitung aus dem ohnehin geschützten Datenschlüssel.
- **Streamende Verschlüsselung in Blöcken:** erst nötig, wenn sehr große Dateien abgelegt werden.
  Heute sind Belege auf 20 MB begrenzt und werden ohnehin ganz gelesen.

## Folgen

- Noch im Klartext: hochgeladene Importdateien in `import-tmp/` (höchstens einen Tag, ZIP-Upload in
  Teilen bis 2 GB). Das ändert sich mit dem neuen Übernahmeweg (Plan S3).
- Wer Dateien aus dem Datenordner direkt öffnen will, braucht die App. Das Notfallblatt (S4)
  muss den Datenschlüssel enthalten, damit Datenbank **und** Dateien ohne die App des alten
  Rechners wiederherstellbar sind.
- Tests: `src/lib/server/dateiKrypto.spec.ts`; `desktop/werkzeug/abnahme.mjs` prüft im gepackten
  Programm, dass alle abgelegten Dateien verschlüsselt sind und der Rechnungstext weder im
  Datenordner noch im Chromium-Profil im Klartext steht.
