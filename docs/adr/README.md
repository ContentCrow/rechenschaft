# Architekturentscheidungen (ADR)

Wichtige Entscheidungen mit Begründung. Ein ADR wird nicht nachträglich umgeschrieben. Ändert sich
eine Entscheidung, entsteht ein neues ADR, das das alte ersetzt („Ersetzt durch …“).

| Nr. | Entscheidung | Status |
| --- | --- | --- |
| [0001](0001-lizenz-mpl-2.0.md) | Lizenz MPL-2.0, Beiträge per DCO | angenommen |
| [0002](0002-ein-abschlussgeraet.md) | Ein Abschlussgerät je Firma: der Desktop | angenommen |
| [0003](0003-sicherungsziele.md) | Sicherung mit restic auf Ordner, SFTP und S3 | angenommen |
| [0004](0004-nutzermodell.md) | Eine Person, eine Firma | angenommen |
| [0005](0005-desktop-huelle.md) | Desktop-Hülle: Electron | angenommen |
| [0006](0006-datenschluessel-und-anwendungspasswort.md) | Datenschlüssel und Anwendungspasswort | angenommen |
| [0007](0007-rechnungsabschluss-als-ein-vorgang.md) | Rechnungsabschluss als ein Vorgang | angenommen |
| [0008](0008-dateien-verschluesselt-ablegen.md) | Dateien verschlüsselt ablegen | angenommen |
| [0009](0009-updates.md) | Updates über GitHub-Releases | angenommen, teils ersetzt durch 0011 |
| [0010](0010-rueckmeldungen.md) | Fehler melden und Funktionen vorschlagen | angenommen |
| [0011](0011-updates-bis-zur-signatur-nur-melden.md) | Updates bis zur Signatur nur melden | angenommen |
| [0012](0012-sicherung-als-generation.md) | Sicherung als Generation, Notfallblatt und Wiederherstellung | angenommen |
| [0013](0013-eigenes-paket-fuer-macos-12.md) | Eigenes Paket für macOS 12 | angenommen |

## Vorlage

```markdown
# NNNN – Titel

Status: vorgeschlagen | angenommen | ersetzt durch NNNN · Datum: JJJJ-MM-TT

## Kontext
Was ist die Lage, welches Problem ist zu lösen?

## Entscheidung
Was wird gemacht?

## Betrachtete Alternativen
Was wurde verworfen und warum?

## Folgen
Was wird dadurch leichter, was schwerer, was ist zu beachten?
```
