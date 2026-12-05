# 0001 – Lizenz MPL-2.0, Beiträge per DCO

Status: angenommen · Datum: 2026-11-22

## Kontext

Rechenschaft wird als Open Source veröffentlicht: als Desktop-App für Windows, macOS und Linux und als
Handy-Begleiter, später auch über App Stores. Die Lizenz soll Änderungen an Rechenschaft offen halten,
den Vertrieb über App Stores nicht behindern und ohne Rechteübertragung durch Beitragende auskommen.
Alle Abhängigkeiten stehen unter MIT, MIT-0, ISC, BSD, Apache-2.0, 0BSD, Zlib, OFL-1.1 (Schrift) oder
MPL-2.0 und sind damit vereinbar.

## Entscheidung

- Rechenschaft steht unter der **Mozilla Public License 2.0** ([LICENSE](../../LICENSE)).
- Beiträge bestätigen ihre Herkunft per **Developer Certificate of Origin 1.1** (`Signed-off-by`),
  ohne CLA ([CONTRIBUTING.md](../../CONTRIBUTING.md)).
- Neue Abhängigkeiten brauchen eine Lizenz aus der Positivliste. `npm run lizenzen` prüft das in der
  CI.
- Jedes ausgelieferte Paket (Installer, APK) bekommt eine Liste der enthaltenen Fremdkomponenten mit
  Lizenzhinweisen und eine SBOM.

## Betrachtete Alternativen

- **GPL-3.0 mit Zusatzerlaubnis für App Stores:** Forks müssten vollständig offen bleiben. Die
  Store-Verträge gelten aber als „weitere Einschränkung“, deshalb wäre eine Zusatzerlaubnis nach § 7
  ab dem ersten Commit nötig. Mehr Rechtsaufwand, Beitragende müssten ihr zustimmen.
- **AGPL-3.0:** Die Netzwerkklausel bringt ohne Server-Betrieb kaum etwas, sonst wie GPL.
- **MIT/Apache-2.0:** am einfachsten, erlaubt aber geschlossene kommerzielle Ableger ohne Rückfluss
  von Verbesserungen.

## Folgen

- Änderungen an Rechenschaft-Dateien müssen bei Weitergabe offengelegt werden. Der Einbau in größere,
  anders lizenzierte Werke bleibt möglich (Datei-Copyleft).
- Bei Weitergabe der ausführbaren Form müssen Empfänger den Quellcode beziehen können (MPL § 3.2). Das
  öffentliche Repo und ein Hinweis in der App („Über“) erfüllen das.
- App-Store-Vertrieb ist ohne Zusatzklauseln möglich.
- Alle Rechte an bisherigen Inhalten (Code, Screenshots, Beispiele, Symbol) liegen beim Maintainer und
  sind damit lizenzierbar.
