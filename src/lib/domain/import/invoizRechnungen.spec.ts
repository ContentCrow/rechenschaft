import { describe, expect, it } from 'vitest';
import {
	nummerAusDateiname,
	parseInvoizPdfText,
	parseInvoizRechnungsliste
} from './invoizRechnungen';

describe('Rechnungsliste', () => {
	const kopf = [
		'Nr',
		'Status',
		'Kunde',
		'Rechnungsdatum',
		'Fälligkeitsdatum',
		'Brutto',
		'Offener Betrag'
	];
	it('liest Zeilen mit Text- und Zahlformaten', () => {
		const z = parseInvoizRechnungsliste([
			kopf,
			['0088', 'Offen', 'Beispiel Kultur gGmbH ', '31.10.2026', '14.11.2026', 2000, 2000],
			['0087', 'Bezahlt', 'Muster Werbetechnik', '29.10.2026', '12.11.2026', 137.5, 0],
			['0081', 'Storniert', 'Bestattungen', '20.09.2026', '04.10.2026', 540, 0],
			[null, null, null, null, null, null, null]
		]);
		expect(z).toHaveLength(3);
		expect(z[0]).toMatchObject({
			nummer: '0088',
			status: 'offen',
			kunde: 'Beispiel Kultur gGmbH',
			rechnungsdatum: '2026-10-31',
			faelligAm: '2026-11-14',
			bruttoCent: 200000,
			offenCent: 200000,
			fehler: []
		});
		expect(z[1]).toMatchObject({ status: 'bezahlt', bruttoCent: 13750 });
		expect(z[2].status).toBe('storniert');
	});
	it('erkennt falsche Dateien', () => {
		expect(() => parseInvoizRechnungsliste([['Nr', 'Typ', 'Name']])).toThrow(/Rechnungsliste/);
	});
});

describe('PDF-Text', () => {
	it('Rechnung 0088 (Zeilen wie aus dem echten PDF)', () => {
		const d = parseInvoizPdfText([
			'Erika Muster - Weg 1 - 44793 Bochum',
			'Beispiel Kulturgemeinschaft gGmbH Rechnungs-Nr. 0088',
			'Beispielstraße 25 Kunden-Nr. 10027',
			'44789 Bochum Rechnungsdatum 31.10.2026',
			'Rechnung',
			'Bezeichnung Menge Preis Gesamt',
			'09.2026 - Erweiterung 1,00 Stk. 2.000,00 € 2.000,00 €',
			'Gesamt 2.000,00 €'
		]);
		expect(d).toEqual({
			nummer: '0088',
			kundennummer: '10027',
			rechnungsdatum: '2026-10-31',
			storno: false,
			stornoZu: null,
			bruttoCent: 200000
		});
	});
	it('Stornorechnung 0081-S', () => {
		const d = parseInvoizPdfText([
			'Bestattungen Beispiel e.K. Rechnungs-Nr. 0081-S',
			'Max Mustermann Kunden-Nr. 10030',
			'Musterweg 6 Rechnungsdatum 19.10.2026',
			'Stornorechnung',
			'zur Rechnungs-Nr. 0081',
			'Gesamt -540,00 €'
		]);
		expect(d).toMatchObject({
			nummer: '0081-S',
			storno: true,
			stornoZu: '0081',
			bruttoCent: -54000,
			rechnungsdatum: '2026-10-19'
		});
	});
	it('Dateiname als Rückfall', () => {
		expect(nummerAusDateiname('Rechnung_0088.pdf')).toEqual({ nummer: '0088', storno: false });
		expect(nummerAusDateiname('Stornorechnung_0081-S.pdf')).toEqual({
			nummer: '0081-S',
			storno: true
		});
		expect(nummerAusDateiname('scan.pdf')).toBeNull();
	});
});
