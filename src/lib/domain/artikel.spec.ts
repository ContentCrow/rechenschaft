import { expect, it } from 'vitest';
import { validiereArtikel } from './artikel';

it('liest deutschen Preis und Standard-Steuersatz', () => {
	const r = validiereArtikel({
		nummer: '3',
		bezeichnung: 'Regulärer Stundensatz',
		preis: '35,00',
		einheitId: '2'
	});
	expect(r.ok).toBe(true);
	expect(r.werte).toMatchObject({
		preisNettoCent: 3500,
		steuersatzHundertstel: 1900,
		einheitId: 2
	});
});

it('meldet Fehler', () => {
	const r = validiereArtikel({ nummer: '', bezeichnung: '', preis: 'abc' });
	expect(Object.keys(r.fehler).sort()).toEqual(['bezeichnung', 'nummer', 'preis']);
});
