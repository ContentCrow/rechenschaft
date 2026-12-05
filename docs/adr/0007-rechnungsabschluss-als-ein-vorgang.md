# 0007 – Rechnungsabschluss als ein Vorgang

Status: angenommen · Datum: 2026-11-22

## Kontext

Beim Abschluss einer Rechnung wurde zuerst die Nummer vergeben und die Daten eingefroren, danach
in einem zweiten Schritt die E-Rechnung (XRechnung) erzeugt und archiviert. Brach dieser zweite
Schritt ab, stand eine vergebene Nummer ohne E-Rechnung da, und die Oberfläche meldete einen
Fehler, obwohl die Rechnung schon abgeschlossen war. Ein doppelt gesendetes Formular endete mit
„bereits abgeschlossen“. Die Rücknahme eines Abschlusses prüfte nur, ob ein PDF erzeugt wurde,
nicht, ob das XML schon heruntergeladen war. Außerdem blieb nach einer Rücknahme das alte XML
verknüpft, sodass ein erneuter Abschluss nach einer Korrektur das veraltete XML ausgeliefert hätte.

## Entscheidung

- **Ein Vorgang, eine Transaktion:** Nummer vergeben, Firmen-, Kunden- und Steuerdaten einfrieren
  und das XML archivieren geschehen in derselben SQLite-Transaktion
  (`schliesseRechnungAb` in `src/lib/server/abschluss.ts`). Bricht etwas ab – Fehler oder
  Prozessende –, bleibt der Entwurf ohne Nummer. Der Nummernkreis ist dann unverändert, der
  nächste Versuch bekommt dieselbe Nummer. Eine schon geschriebene XML-Datei ohne Datensatz räumt
  das bestehende Aufräumen als verwaist weg.
- **Wiederholbar:** Die Rechnungsseite vergibt beim Laden eine Vorgangskennung, die mit dem
  Abschluss gespeichert wird (`rechnungen.abschluss_vorgang`). Ein zweiter Aufruf mit derselben
  Kennung liefert dieselbe Nummer statt eines Fehlers.
- **Fortsetzen beim Start:** `setzeAbschluesseFort` zieht für abgeschlossene E-Rechnungen ohne
  archiviertes XML das XML nach (Altbestand, Stornorechnungen). Nummern werden dabei nie vergeben.
- **„Ausgegeben“:** Der erste erfolgreiche Abruf von PDF oder XML setzt `rechnungen.ausgegeben_am`.
  Danach ist eine Rücknahme gesperrt, es bleibt das Storno. Bestand: Jede Rechnung mit archiviertem
  PDF oder XML gilt als ausgegeben, weil frühere XML-Abrufe nicht festgehalten wurden.
- **Rücknahme** löst das nie abgerufene XML von der Rechnung und löscht dessen Datensatz. Ein
  neuer Abschluss erzeugt es aus dem dann gültigen Stand.

## Betrachtete Alternativen

- **Zustandskette** `entwurf → nummer_vergeben → archiviert → abgeschlossen` mit Fortsetzung beim
  Start (so im Plan 4.4 vorgesehen): bildet Zwischenstände ab, die es mit einer Transaktion gar
  nicht erst gibt, und bräuchte für jeden Zwischenstand eigene Wiederaufnahme und Tests. Da das XML
  ausschließlich aus Daten der Datenbank entsteht und synchron erzeugt wird, passt alles in eine
  Transaktion.
- **PDF ebenfalls im Abschluss erzeugen:** Das PDF braucht den Drucker (Chromium bzw. Electron)
  und ist asynchron. Es bleibt beim ersten Abruf erzeugt und dann eingefroren.

## Folgen

- Gilt für Desktop- und Serverbetrieb gleichermaßen; im Serverbetrieb ist es eine
  Fehlerkorrektur am bestehenden Abschluss.
- Migration `0020_abschluss_vorgang` ergänzt beide Spalten und füllt `ausgegeben_am` für den Bestand.
- Tests: `src/lib/server/abschluss.spec.ts` (Abbruch, Wiederholung, Fortsetzen, Rücknahme,
  Ausgabesperre), `desktop/werkzeug/abnahme.mjs` (doppelter Abschluss, Rücknahmesperre im
  gepackten Programm).
