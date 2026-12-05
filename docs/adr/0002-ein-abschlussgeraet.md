# 0002 – Ein Abschlussgerät je Firma: der Desktop

Status: angenommen · Datum: 2026-11-22

## Kontext

Rechnungsnummern müssen einmalig und fortlaufend vergeben werden (§ 14 Abs. 4 Nr. 4 UStG), Lücken
müssen erklärbar sein (GoBD). Schließen zwei Geräte offline Rechnungen ab, können sie dieselbe Nummer
vergeben oder denselben Entwurf mit verschiedenen Inhalten abschließen. Ein erfolgreicher Abgleich
reserviert keine Nummer. Gerätekürzel im Nummernkreis (z. B. `2027-L-0001`) wären zwar zulässig,
erzeugen aber erklärungsbedürftige Lücken und lösen konkurrierende Abschlüsse nicht. Beide externen
Prüfberichte zum Release-Plan raten zu einer einzigen Abschlusszuständigkeit.

## Entscheidung

- Je Firma gibt es **genau ein Abschlussgerät: die Desktop-App**. Nur sie vergibt Rechnungs-, Angebots-
  und Stornonummern und schreibt Rechnungen fest.
- Handy-Begleiter und QR-Upload liefern nur **Belege und Entwürfe** zu und lesen eine Zusammenfassung.
  Sie vergeben keine Nummern und buchen nichts.
- Eine spätere **Übergabe des Abschlussrechts** zwischen zwei Desktop-Geräten (z. B. Laptop und PC)
  bleibt möglich, als eigener, überprüfbarer Schritt und in einem eigenen ADR.

## Betrachtete Alternativen

- **Gerätekürzel im Nummernkreis:** offline möglich, aber Lücken und konkurrierende Abschlüsse
  desselben Entwurfs bleiben ungelöst.
- **Abschluss nur nach erfolgreichem Abgleich:** schützt nicht, wenn zwei Geräte gleichzeitig vom
  selben Stand ausgehen.
- **Mehrere gleichberechtigte Geräte mit Feld-Zusammenführung:** setzt Rechnungen aus verschiedenen
  Ständen zusammen, für Buchhaltung ungeeignet.

## Folgen

- Der Nummernkreis bleibt so streng fortlaufend wie heute. Die Verfahrensdokumentation bleibt einfach.
- Kein Mehrgeräte-Abgleich der Datenbank in 1.0 nötig. Das spart den größten Teil des Risikos.
- Wer auf mehreren Rechnern abschließen will, braucht die spätere Übergabe oder muss bis dahin an einem
  Rechner arbeiten.
- Abschluss, Archivierung und Ausgabe laufen als wiederaufnehmbarer Vorgang mit Vorgangs-ID. Nach
  einem Absturz entsteht genau ein Abschluss mit derselben Nummer.
