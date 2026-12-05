import { expect, it } from 'vitest';
import { kleinunternehmerAmpel, steuerstatusAm } from './steuer';

const liste = [
	{
		art: 'kleinunternehmer' as const,
		versteuerung: null,
		gueltigAb: '2023-01-01',
		gueltigBis: '2027-06-14'
	},
	{
		art: 'regelbesteuert' as const,
		versteuerung: 'ist' as const,
		gueltigAb: '2027-06-15',
		gueltigBis: null
	}
];

it('wählt den am Datum gültigen Status', () => {
	expect(steuerstatusAm(liste, '2026-11-01')?.art).toBe('kleinunternehmer');
	expect(steuerstatusAm(liste, '2027-06-15')?.art).toBe('regelbesteuert');
	expect(steuerstatusAm(liste, '2020-01-01')).toBeNull();
});

it('Ampel', () => {
	expect(kleinunternehmerAmpel(8_987_56, 10_610_00).stufe).toBe('gruen');
	expect(kleinunternehmerAmpel(8_987_56, 21_000_00).stufe).toBe('gelb');
	expect(kleinunternehmerAmpel(26_000_00, 5_000_00).stufe).toBe('rot');
});
