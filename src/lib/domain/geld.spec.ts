import { describe, expect, it } from 'vitest';
import {
	bruttoAusNettoCent,
	formatEuro,
	nettoAusBruttoCent,
	parseBetragCent,
	parseMengeZt,
	positionGesamtCent,
	rechnungsSummen,
	verteile
} from './geld';

describe('parseBetragCent', () => {
	it.each([
		['1.234,56', 123456],
		['1234,56', 123456],
		['1234.56', 123456],
		['1.250', 125000],
		['35', 3500],
		['0,5', 50],
		['-3,5', -350],
		['2.000,00 €', 200000],
		['0,005', 1],
		['0,004', 0]
	])('%s -> %i', (eingabe, erwartet) => {
		expect(parseBetragCent(eingabe)).toBe(erwartet);
	});

	it('lehnt Unsinn ab', () => {
		expect(() => parseBetragCent('abc')).toThrow();
		expect(() => parseBetragCent('')).toThrow();
	});
});

describe('Positionen', () => {
	it('Menge × Preis', () => {
		expect(positionGesamtCent(parseMengeZt('1'), 200000)).toBe(200000);
		expect(positionGesamtCent(parseMengeZt('3'), 3500)).toBe(10500);
		expect(positionGesamtCent(parseMengeZt('1,5'), 3500)).toBe(5250);
	});

	it('rundet kaufmännisch auf Cent', () => {
		// 0,3333 Std. × 35,00 € = 11,6655 € -> 11,67 €
		expect(positionGesamtCent(3333, 3500)).toBe(1167);
	});

	it('berücksichtigt Rabatt', () => {
		// 10 % Rabatt auf 70,00 €
		expect(positionGesamtCent(10000, 7000, 1000)).toBe(6300);
	});
});

describe('Rechnungssummen', () => {
	const pos = [
		{ gesamtNettoCent: 10000, steuersatzHundertstel: 1900 },
		{ gesamtNettoCent: 5000, steuersatzHundertstel: 700 }
	];
	it('Kleinunternehmer: keine Steuer', () => {
		expect(rechnungsSummen(pos, true)).toEqual({
			nettoCent: 15000,
			steuerCent: 0,
			bruttoCent: 15000
		});
	});
	it('Regelbesteuerung: Steuer je Satz', () => {
		expect(rechnungsSummen(pos, false)).toEqual({
			nettoCent: 15000,
			steuerCent: 1900 + 350,
			bruttoCent: 17250
		});
	});
});

describe('Netto/Brutto', () => {
	it('rechnet beide Richtungen', () => {
		expect(bruttoAusNettoCent(3500, 1900)).toBe(4165);
		expect(nettoAusBruttoCent(4165, 1900)).toBe(3500);
		expect(nettoAusBruttoCent(963, 1900)).toBe(809);
	});
});

it('formatiert Euro deutsch', () => {
	expect(formatEuro(200000).replace(/\s/g, ' ')).toBe('2.000,00 €');
});

describe('verteile', () => {
	it('verliert keinen Cent, auch bei krummen und negativen Beträgen', () => {
		for (const betrag of [1, 2, 3333, -3333, 100001])
			for (const gewichte of [[1], [1, 1, 1], [11900, 5350], [0, 5], [7, 0, 13]]) {
				const teile = verteile(betrag, gewichte);
				expect(teile.reduce((s, t) => s + t, 0)).toBe(betrag);
				gewichte.forEach((g, i) => g === 0 && expect(Math.abs(teile[i])).toBe(0));
			}
		expect(verteile(500, [0, 0])).toEqual([500, 0]);
	});
});
