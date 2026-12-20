# Archivformat: Rechenschaft-Vollexport

Stand: Exportversion 2 (Rechenschaft ab 0.3.7 bzw. Desktop 0.1). Der Vollexport enthält alle Daten
einer Firma: Stammdaten, Rechnungen, Belege, Einstellungen. Er dient dem Umzug, der
Wiederherstellung und der Aufbewahrung – auch ohne Rechenschaft lesbar, weil alles in offenen
Formaten vorliegt (CSV, PDF, XML, JSON).

Erzeugt wird er unter **Einstellungen → Import & Export → Rechenschaft-Export**, eingespielt unter
**Willkommen** (leere Instanz) oder **Einstellungen → Import & Export**. Code:
`src/lib/server/vollexport.ts`.

## Aufbau der ZIP-Datei

```
manifest.json              Format, Version, Zeilen je Tabelle, Prüfsummen, Kennzahlen
LIESMICH.txt               Kurzbeschreibung für Menschen
daten/<tabelle>.csv        eine CSV je Tabelle (siehe „Tabellen“)
rechnungen/<jahr>/…        archivierte Rechnungs-PDFs, XRechnungen, invoiz-Originale
belege/ausgaben/<jahr>/…   Belege zu Ausgaben
belege/anlagen/<jahr>/…    Belege zu Anlagen
belege/finanzierungen/…    Belege zu Finanzierungen
einstellungen/…            Logo, Unterschrift
kunden/…                   Dateien zu Kunden
sonstige/…                 Dateien ohne erkennbaren Besitzer
```

Die Reihenfolge der Einträge ist nicht festgelegt. Seit dem streamenden Export (S4) steht
`manifest.json` am Ende, weil die Prüfsummen erst nach dem Lesen aller Dateien feststehen; beim
Einlesen wird es an beliebiger Stelle gefunden. Ab Version 2 gilt das Manifest beim Import als
Vertrag: Fehlen Kennzahlen, eine darin genannte Tabelle oder Zeilen, wird nichts eingespielt.

Dateinamen sind sprechend (Nummer, Name, Datum) und eindeutig. Maßgeblich für die Zuordnung ist
die Spalte `datei` in `daten/dateien.csv`, nicht der Name.

## manifest.json

| Feld | Bedeutung |
| --- | --- |
| `format` | immer `rechenschaft-export` |
| `version` | Exportversion (diese Beschreibung: 2). Ein Import lehnt neuere Versionen ab |
| `app` | Version der App, die exportiert hat |
| `schemaStand` | Zeitstempel der letzten eingespielten Datenbank-Migration |
| `erstelltAm` | Zeitpunkt des Exports (ISO 8601, UTC) |
| `generation` | nur im Export einer Datensicherung: Kennung des zugehörigen Datenstands |
| `tabellen` | Zeilen je Tabelle |
| `dateien` | Zahl der Dateien im Export |
| `hashes` | ab v2: SHA-256 je Datei (Pfad im Export → Prüfsumme des Inhalts) |
| `profile` | ab v2: Profilstände der archivierten E-Rechnungen (Spezifikationskennung BT-24 → Anzahl), z. B. `urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0` |
| `kennzahlen` | ab v2: Werte zum Abgleich nach dem Import (unten) |
| `warnungen` | Auffälligkeiten beim Export, z. B. abweichende Prüfsummen oder Dateien, die in der Ablage fehlten (sie fehlen dann auch im Export; ein Import lehnt ihn ab) |

### Kennzahlen

Nach einem Import berechnet Rechenschaft dieselben Werte neu und vergleicht sie mit dem Manifest,
**bevor** etwas festgeschrieben wird. Weicht etwas ab, wird nichts übernommen.

| Kennzahl | Inhalt |
| --- | --- |
| `rechenstand` | Stand der Berechnung von EÜR und DATEV (fehlt bei 1). Weicht er von dem der einlesenden App ab, entfallen die Vergleiche unter `jahre` |
| `zeilen` | Zeilen je Tabelle |
| `dateien` | Zahl der Dateien und SHA-256 über die sortierten Prüfsummen aller Dateien |
| `offenePostenCent` | Summe der offenen Beträge abgeschlossener Rechnungen in Cent |
| `jahre.<jahr>.euer` | Prüfsumme (SHA-256, gekürzt) über das EÜR-Ergebnis des Jahres |
| `jahre.<jahr>.datev` | Prüfsumme über die DATEV-Buchungen des Jahres |
| `jahre.<jahr>.datevCent` | Summe der DATEV-Buchungsbeträge in Cent |

Exporte der Version 1 haben weder `hashes` noch `kennzahlen`. Sie lassen sich weiter einspielen;
geprüft werden dann Zeilen, Verweise und die Prüfsumme jeder einzelnen Datei.

## CSV-Dateien

- Trennzeichen Semikolon, Zeichensatz UTF-8 mit BOM, Zeilenende CRLF.
- Leeres Feld = kein Wert (`NULL`), `""` = leerer Text.
- `*_cent`: Geldbeträge in Cent (12345 = 123,45 €).
- `*_hundertstel`: Prozent in Hundertstel (1900 = 19 %).
- `menge_zehntausendstel`: Mengen in Zehntausendstel (15000 = 1,5).
- `kurs_e8`: Wechselkurs × 100 000 000.
- Kalenderdaten als `JJJJ-MM-TT`, Zeitstempel (`*_am`) als ISO-Zeit in UTC.
- JSON-Spalten (Schnappschüsse, Vorlagen) enthalten den gespeicherten Stand unverändert.
- Wahrheitswerte als `0`/`1`.
- Schlüssel (`id`) bleiben beim Import erhalten; alle Verweise zeigen auf diese Schlüssel.

## Dateien

Jede Datei liegt **unverändert** im Export, so wie sie archiviert wurde – Rechnungs-PDFs als
PDF/A-3 mit eingebetteter XRechnung, XRechnungen als XML, Belege im Originalformat. Die Prüfsumme
steht in `daten/dateien.csv` (`sha256`) und ab v2 zusätzlich im Manifest. In der Desktop-App sind
die Dateien auf der Festplatte verschlüsselt (ADR 0008); im Export liegen sie entschlüsselt vor.

## Import-Regeln

- Nur in eine leere Instanz (keine Kunden, Artikel, Rechnungen, Ausgaben, Anlagen,
  Finanzierungen). Ein zweiter Import wird abgelehnt – er würde alles doppelt anlegen.
- Alles in einer Transaktion: Verweise (`PRAGMA foreign_key_check`), Datei-Prüfsummen und
  Kennzahlen werden vor dem Festschreiben geprüft. Ein Fehler oder Abbruch lässt die Instanz
  unverändert.
- Fehlen Spalten (älterer Export), gelten die Standardwerte. Unbekannte Spalten (neuerer Export)
  führen zur Ablehnung.
- In `aktivitaeten` wird der Nutzerbezug auf die Person der neuen Instanz gesetzt.

## Tabellen

Reihenfolge = Einfügereihenfolge beim Import (Eltern vor Kindern). „Verweis“ nennt die Tabelle und
Spalte, auf die eine Spalte zeigt.

<!-- tabellen:anfang (erzeugt, nicht von Hand ändern) -->

### firmen

Auswahl: `id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| name | TEXT | ja |  |
| inhaber_vorname | TEXT | ja |  |
| inhaber_nachname | TEXT | ja |  |
| strasse | TEXT | ja |  |
| plz | TEXT | ja |  |
| ort | TEXT | ja |  |
| land | TEXT | ja |  |
| email | TEXT | ja |  |
| telefon | TEXT | ja |  |
| website | TEXT | ja |  |
| steuernummer | TEXT | ja |  |
| ust_idnr | TEXT | ja |  |
| bank_name | TEXT | ja |  |
| iban | TEXT | ja |  |
| bic | TEXT | ja |  |
| logo_datei_id | INTEGER |  |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |
| euer_waehrung | TEXT | ja |  |
| deaktivierte_module | TEXT |  |  |
| tabellen_spalten | TEXT |  |  |
| verwaltung | INTEGER | ja |  |
| datev | TEXT |  |  |

### auswahllisten

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| typ | TEXT | ja |  |
| wert | TEXT | ja |  |
| sortierung | INTEGER | ja |  |

### einheiten

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| name | TEXT | ja |  |
| code_unece | TEXT | ja |  |
| sortierung | INTEGER | ja |  |

### zahlungsbedingungen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| name | TEXT | ja |  |
| art | TEXT | ja |  |
| tage | INTEGER | ja |  |
| text_vorlage | TEXT | ja |  |
| ist_standard | INTEGER | ja |  |

### steuerstatus

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| art | TEXT | ja |  |
| versteuerung | TEXT |  |  |
| gueltig_ab | TEXT | ja |  |
| gueltig_bis | TEXT |  |  |

### nummernkreise

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| dokumenttyp | TEXT | ja |  |
| praefix | TEXT | ja |  |
| trenner | TEXT | ja |  |
| datumsformat | TEXT | ja |  |
| stellen | INTEGER | ja |  |
| suffix | TEXT | ja |  |
| naechste_nr | INTEGER | ja |  |
| jaehrlich_zuruecksetzen | INTEGER | ja |  |
| zaehler_jahr | INTEGER |  |  |

### textbausteine

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| dokumenttyp | TEXT | ja |  |
| schluessel | TEXT | ja |  |
| text | TEXT | ja |  |

### vorlagen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| version | INTEGER | ja |  |
| konfiguration | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |

### kunden

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| nummer | TEXT | ja |  |
| typ | TEXT | ja |  |
| firmenname | TEXT | ja |  |
| namenszusatz | TEXT | ja |  |
| anrede | TEXT | ja |  |
| titel | TEXT | ja |  |
| vorname | TEXT | ja |  |
| nachname | TEXT | ja |  |
| strasse | TEXT | ja |  |
| plz | TEXT | ja |  |
| ort | TEXT | ja |  |
| land | TEXT | ja |  |
| email | TEXT | ja |  |
| website | TEXT | ja |  |
| telefon | TEXT | ja |  |
| telefon2 | TEXT | ja |  |
| mobil | TEXT | ja |  |
| fax | TEXT | ja |  |
| ust_idnr | TEXT | ja |  |
| leitweg_id | TEXT | ja |  |
| kategorie_id | INTEGER |  | auswahllisten.id |
| zahlungsbedingung_id | INTEGER |  | zahlungsbedingungen.id |
| rabatt_hundertstel | INTEGER | ja |  |
| anmerkung | TEXT | ja |  |
| anmerkung_anzeigen | INTEGER | ja |  |
| archiviert_am | INTEGER |  |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |

### ansprechpartner

Auswahl: `kunde_id IN (SELECT id FROM kunden WHERE firma_id = Firma)`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| kunde_id | INTEGER | ja | kunden.id |
| anrede | TEXT | ja |  |
| titel | TEXT | ja |  |
| vorname | TEXT | ja |  |
| nachname | TEXT | ja |  |
| position | TEXT | ja |  |
| email | TEXT | ja |  |
| telefon | TEXT | ja |  |
| mobil | TEXT | ja |  |

### notizen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| kunde_id | INTEGER |  | kunden.id |
| datum | TEXT | ja |  |
| text | TEXT | ja |  |
| quelle | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |

### vereinbarungen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| kunde_id | INTEGER | ja | kunden.id |
| gueltig_ab | TEXT | ja |  |
| gueltig_bis | TEXT |  |  |
| stundensatz_cent | INTEGER |  |  |
| rechnungsempfaenger_id | INTEGER |  | kunden.id |
| rhythmus | TEXT | ja |  |
| umfang | TEXT | ja |  |
| notiz | TEXT | ja |  |
| todos_erzeugt_bis | TEXT |  |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |
| kontingent_minuten | INTEGER |  |  |
| gewerblich | INTEGER | ja |  |

### artikel

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| nummer | TEXT | ja |  |
| bezeichnung | TEXT | ja |  |
| beschreibung | TEXT | ja |  |
| preis_netto_cent | INTEGER | ja |  |
| steuersatz_hundertstel | INTEGER | ja |  |
| einheit_id | INTEGER |  | einheiten.id |
| kategorie_id | INTEGER |  | auswahllisten.id |
| anmerkung | TEXT | ja |  |
| anmerkung_anzeigen | INTEGER | ja |  |
| archiviert_am | INTEGER |  |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |

### rechnungen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| typ | TEXT | ja |  |
| status | TEXT | ja |  |
| nummer | TEXT |  |  |
| kunde_id | INTEGER |  | kunden.id |
| rechnungsdatum | TEXT | ja |  |
| leistung_von | TEXT |  |  |
| leistung_bis | TEXT |  |  |
| faellig_am | TEXT |  |  |
| zahlungsbedingung_id | INTEGER |  | zahlungsbedingungen.id |
| zahlungsbedingung_text | TEXT | ja |  |
| titel | TEXT | ja |  |
| einleitung | TEXT | ja |  |
| schlusstext | TEXT | ja |  |
| infofelder | TEXT |  |  |
| summe_netto_cent | INTEGER | ja |  |
| summe_steuer_cent | INTEGER | ja |  |
| summe_brutto_cent | INTEGER | ja |  |
| firma_snapshot | TEXT |  |  |
| kunde_snapshot | TEXT |  |  |
| steuerstatus_snapshot | TEXT |  |  |
| vorlage_id | INTEGER |  | vorlagen.id |
| abgeschlossen_am | INTEGER |  |  |
| pdf_datei_id | INTEGER |  |  |
| storno_zu_id | INTEGER |  |  |
| quelle | TEXT | ja |  |
| original_pdf_datei_id | INTEGER |  |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |
| stornogrund | TEXT | ja |  |
| e_rechnung | INTEGER | ja |  |
| xml_datei_id | INTEGER |  |  |
| abschluss_vorgang | TEXT |  |  |
| ausgegeben_am | INTEGER |  |  |

### positionen

Auswahl: `rechnung_id IN (SELECT id FROM rechnungen WHERE firma_id = Firma)`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| rechnung_id | INTEGER | ja | rechnungen.id |
| pos | INTEGER | ja |  |
| artikel_id | INTEGER |  | artikel.id |
| artikelnummer | TEXT | ja |  |
| bezeichnung | TEXT | ja |  |
| beschreibung | TEXT | ja |  |
| menge_zehntausendstel | INTEGER | ja |  |
| einheit_name | TEXT | ja |  |
| einheit_code | TEXT | ja |  |
| einzelpreis_cent | INTEGER | ja |  |
| rabatt_hundertstel | INTEGER | ja |  |
| steuersatz_hundertstel | INTEGER | ja |  |
| steuerkategorie | TEXT | ja |  |
| gesamt_netto_cent | INTEGER | ja |  |

### zahlungen

Auswahl: `rechnung_id IN (SELECT id FROM rechnungen WHERE firma_id = Firma)`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| rechnung_id | INTEGER | ja | rechnungen.id |
| datum | TEXT | ja |  |
| betrag_cent | INTEGER | ja |  |
| notiz | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |
| vorgang | TEXT |  |  |

### angebote

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| status | TEXT | ja |  |
| nummer | TEXT |  |  |
| kunde_id | INTEGER |  | kunden.id |
| angebotsdatum | TEXT | ja |  |
| gueltig_bis | TEXT |  |  |
| titel | TEXT | ja |  |
| anrede | TEXT | ja |  |
| einleitung | TEXT | ja |  |
| zahlungstext | TEXT | ja |  |
| schlusstext | TEXT | ja |  |
| summe_netto_cent | INTEGER | ja |  |
| summe_steuer_cent | INTEGER | ja |  |
| summe_brutto_cent | INTEGER | ja |  |
| firma_snapshot | TEXT |  |  |
| kunde_snapshot | TEXT |  |  |
| steuerstatus_snapshot | TEXT |  |  |
| vorlage_id | INTEGER |  | vorlagen.id |
| abgeschlossen_am | INTEGER |  |  |
| angenommen_am | TEXT |  |  |
| abgelehnt_am | TEXT |  |  |
| rechnung_id | INTEGER |  | rechnungen.id |
| notiz | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |

### angebot_positionen

Auswahl: `angebot_id IN (SELECT id FROM angebote WHERE firma_id = Firma)`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| angebot_id | INTEGER | ja | angebote.id |
| pos | INTEGER | ja |  |
| artikel_id | INTEGER |  | artikel.id |
| artikelnummer | TEXT | ja |  |
| bezeichnung | TEXT | ja |  |
| beschreibung | TEXT | ja |  |
| menge_zehntausendstel | INTEGER | ja |  |
| einheit_name | TEXT | ja |  |
| einheit_code | TEXT | ja |  |
| einzelpreis_cent | INTEGER | ja |  |
| rabatt_hundertstel | INTEGER | ja |  |
| steuersatz_hundertstel | INTEGER | ja |  |
| steuerkategorie | TEXT | ja |  |
| gesamt_netto_cent | INTEGER | ja |  |

### ausgaben

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| empfaenger | TEXT | ja |  |
| beschreibung | TEXT | ja |  |
| belegdatum | TEXT | ja |  |
| zahlungsdatum | TEXT |  |  |
| betrag_netto_cent | INTEGER | ja |  |
| steuersatz_hundertstel | INTEGER | ja |  |
| betrag_brutto_cent | INTEGER | ja |  |
| kategorie_id | INTEGER |  | auswahllisten.id |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |
| nummer | TEXT | ja |  |
| bemerkung | TEXT | ja |  |
| quelle | TEXT | ja |  |
| kategorie | TEXT |  |  |

### anlagen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| bezeichnung | TEXT | ja |  |
| anschaffungsdatum | TEXT | ja |  |
| zahlungsdatum | TEXT |  |  |
| betrag_brutto_cent | INTEGER | ja |  |
| steuersatz_hundertstel | INTEGER | ja |  |
| betrag_netto_cent | INTEGER | ja |  |
| anschaffungskosten_cent | INTEGER | ja |  |
| vorsteuer_abziehbar | INTEGER | ja |  |
| methode | TEXT | ja |  |
| nutzungsdauer_jahre | INTEGER | ja |  |
| bemerkung | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |

### finanzierungen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| datum | TEXT | ja |  |
| art | TEXT | ja |  |
| betrag_cent | INTEGER | ja |  |
| beschreibung | TEXT | ja |  |
| quelle | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |

### wechselkurse

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| waehrung | TEXT | ja |  |
| jahr | INTEGER | ja |  |
| kurs_e8 | INTEGER | ja |  |
| quelle | TEXT | ja |  |

### steuerschaetzungen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| jahr | INTEGER | ja |  |
| werte | TEXT | ja |  |
| geaendert_am | INTEGER | ja |  |

### todos

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| kunde_id | INTEGER |  | kunden.id |
| titel | TEXT | ja |  |
| beschreibung | TEXT | ja |  |
| faellig_am | TEXT |  |  |
| status | TEXT | ja |  |
| erledigt_am | INTEGER |  |  |
| sortierung | INTEGER | ja |  |
| vereinbarung_id | INTEGER |  | vereinbarungen.id |
| periode_von | TEXT |  |  |
| periode_bis | TEXT |  |  |
| rechnung_id | INTEGER |  | rechnungen.id |
| quelle | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |
| notiz_id | INTEGER |  | notizen.id |
| farbe | TEXT |  |  |

### zeiten

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| kunde_id | INTEGER |  | kunden.id |
| datum | TEXT | ja |  |
| beschreibung | TEXT | ja |  |
| minuten | INTEGER | ja |  |
| abgerechnet_minuten | INTEGER |  |  |
| todo_id | INTEGER |  | todos.id |
| quelle | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |
| geaendert_am | INTEGER | ja |  |

### benachrichtigung_einstellungen

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| firma_id (Schlüssel) | INTEGER | ja | firmen.id |
| aktiv | INTEGER | ja |  |
| rechnungen | INTEGER | ja |  |
| todos | INTEGER | ja |  |
| wiederholung | TEXT | ja |  |
| geaendert_am | INTEGER | ja |  |

### dateien

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| besitzer_typ | TEXT | ja |  |
| besitzer_id | INTEGER | ja |  |
| art | TEXT | ja |  |
| mime | TEXT | ja |  |
| groesse | INTEGER | ja |  |
| sha256 | TEXT | ja |  |
| original_name | TEXT | ja |  |
| erstellt_am | INTEGER | ja |  |
| datei | TEXT | ja | Pfad der Datei im Export (statt des internen Pfads) |

### aktivitaeten

Auswahl: `firma_id = Firma`

| Spalte | Typ | Pflicht | Verweis |
| --- | --- | --- | --- |
| id (Schlüssel) | INTEGER | ja |  |
| firma_id | INTEGER | ja | firmen.id |
| bezug_typ | TEXT | ja |  |
| bezug_id | INTEGER | ja |  |
| typ | TEXT | ja |  |
| text | TEXT | ja |  |
| nutzer_id | INTEGER |  | nutzer.id |
| erstellt_am | INTEGER | ja |  |

### Nicht exportiert

`nutzer`, `sitzungen`, `anmeldevorgaenge`, `vertraute_geraete`, `einladungen`, `passwort_links`, `instanz_einstellungen`, `__drizzle_migrations`, `sqlite_sequence`, `push_abos`, `benachrichtigungen`, `anmeldungen`, `fehlerprotokoll`, `ereignisse`, `sicherung_einstellungen`, `sicherung_ziele`, `sicherung_laeufe`

<!-- tabellen:ende -->
