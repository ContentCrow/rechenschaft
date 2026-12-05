import { describe, expect, it } from 'vitest';
import { parseInvoizKunden } from './invoizKunden';

const kopf = ['Nr', 'Typ', 'Name', 'Straße', 'PLZ', 'Stadt', 'E-Mail', 'Telefon'];

describe('invoiz-Kundenliste', () => {
	it('liest Firmen und Privatpersonen', () => {
		const { zeilen } = parseInvoizKunden([
			kopf,
			[
				'10000',
				'Privatperson',
				'Erika Maria Muster',
				'Weg 1',
				79837,
				'Häusern',
				'e@example.org',
				null
			],
			['10001', 'Firma', 'Beispiel GmbH ', 'Allee 2', 44789, 'Bochum', null, '0234 1'],
			['10002', 'Firma', 'Sachsen AG', 'Ring 3', 1067, 'Dresden', '', '']
		]);
		expect(zeilen).toHaveLength(3);
		expect(zeilen[0].werte).toMatchObject({
			nummer: '10000',
			typ: 'privat',
			vorname: 'Erika Maria',
			nachname: 'Muster',
			plz: '79837'
		});
		expect(zeilen[0].hinweise.join()).toMatch(/getrennt/);
		expect(zeilen[1].werte).toMatchObject({
			typ: 'firma',
			firmenname: 'Beispiel GmbH',
			telefon: '0234 1',
			land: 'DE'
		});
		expect(zeilen[2].werte.plz).toBe('01067');
		expect(zeilen.every((z) => z.fehler.length === 0)).toBe(true);
	});

	it('meldet doppelte Nummern und fehlende Spalten', () => {
		const { zeilen } = parseInvoizKunden([
			kopf,
			['1', 'Firma', 'A', '', '', '', '', ''],
			['1', 'Firma', 'B', '', '', '', '', '']
		]);
		expect(zeilen[0].fehler.join()).toMatch(/mehrfach/);
		expect(() => parseInvoizKunden([['Foo', 'Bar']])).toThrow(/Kundenliste/);
	});

	it('überspringt Leerzeilen und meldet unbekannte Spalten', () => {
		const r = parseInvoizKunden([
			[...kopf, 'Umsatz'],
			[null, null, null, null, null, null, null, null, null]
		]);
		expect(r.zeilen).toHaveLength(0);
		expect(r.unbekannteSpalten).toEqual(['Umsatz']);
	});
});
