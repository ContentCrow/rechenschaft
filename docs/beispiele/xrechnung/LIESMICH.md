# Beispiel-E-Rechnungen (XRechnung 3.0, CII)

Von Rechenschaft erzeugt, mit **erfundenen Daten** (Muster Design, example.org, Beispiel-IBAN).
Sie dienen zum Prüfen mit einem externen Validator.

| Datei                            | Fall                                                                      |
| -------------------------------- | ------------------------------------------------------------------------- |
| `1-kleinunternehmer.xml`         | § 19 UStG (Kategorie E), Rabatt, Leistungszeitraum, Steuernummer          |
| `2-storno.xml`                   | Storno zu 1 als korrigierte Rechnung (Typ 384) mit Verweis                |
| `3-regelbesteuert.xml`           | 19 % und 7 %, USt-IdNr., ein Leistungstag                                 |
| `4-privatkunde.xml`              | Kleinunternehmer an Privatkunden, ein Leistungstag                        |
| `5-zugferd-kleinunternehmer.pdf` | PDF aus der App (Chromium) mit eingebetteter XRechnung, PDF/A-3b, geprüft |

## Neu erzeugen

```bash
ERECHNUNG_BEISPIELE_AUSGABE=docs/beispiele/xrechnung npx vitest --run xrechnung
```

Windows (PowerShell):

```bash
$env:ERECHNUNG_BEISPIELE_AUSGABE="docs/beispiele/xrechnung"; npx vitest --run xrechnung
```

## Prüfen

Mit dem Mustang-Validator (Java 17+), z. B. Version 2.26.0 von Maven Central
(`org.mustangproject:Mustang-CLI`):

```bash
java -jar Mustang-CLI-2.26.0.jar --action validate --source 1-kleinunternehmer.xml
```

Gültig ist eine Datei, wenn am Ende `<summary status="valid"/>` steht.

Das PDF entsteht über die laufende App (Rechnung als E-Rechnung abschließen, „PDF herunterladen“),
nicht über den Test.

## Stand

02.11.2026: alle vier Dateien mit Mustang-CLI 2.26.0 gültig (Schema, EN 16931, XRechnung 3.0).
Davor schlug BR-CO-26 fehl (keine Verkäuferkennung ohne USt-IdNr.) – behoben in `722d17a`.

`5-zugferd-kleinunternehmer.pdf`: PDF/A-3b gültig (veraPDF in Mustang 2.26.0, 4.283 Prüfregeln, keine
Beanstandung), eingebettetes XML gültig.
