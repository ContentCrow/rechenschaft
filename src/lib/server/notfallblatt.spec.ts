import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { oeffneDatenbank } from './db/oeffnen';
import { sicherungEinstellungen } from './db/schema';
import {
	bestaetigeNotfallblatt,
	gruppiere,
	notfallblattAktuell,
	notfallblattFehlt,
	notfallblattInhalt
} from './notfallblatt';

const g = globalThis as { __rechenschaftDbSchluessel?: string };
const vorher = process.env.RECHENSCHAFT_DESKTOP;
afterEach(() => {
	delete g.__rechenschaftDbSchluessel;
	if (vorher === undefined) delete process.env.RECHENSCHAFT_DESKTOP;
	else process.env.RECHENSCHAFT_DESKTOP = vorher;
});

describe('Notfallblatt', () => {
	it('Schlüssel in Vierergruppen, acht je Zeile', () => {
		expect(gruppiere('ab'.repeat(32))).toEqual([
			'ABAB ABAB ABAB ABAB ABAB ABAB ABAB ABAB',
			'ABAB ABAB ABAB ABAB ABAB ABAB ABAB ABAB'
		]);
	});

	it('Inhalt mit Passwort, Schlüssel und Prüfwert; Bestätigung gilt nur für diese Fassung', () => {
		const db = oeffneDatenbank(':memory:');
		g.__rechenschaftDbSchluessel = 'c'.repeat(64);
		const blatt = notfallblattInhalt(db);
		expect(blatt.passwort).toMatch(/^([A-Z2-9]{5}-){5}[A-Z2-9]{5}$/);
		expect(blatt.schluessel).toHaveLength(2);
		expect(blatt.pruefwert).toMatch(/^[0-9A-F]{8}$/);
		expect(notfallblattAktuell(db)).toBe(false);
		bestaetigeNotfallblatt(db);
		expect(notfallblattAktuell(db)).toBe(true);
		// Neues Sicherungspasswort: gedrucktes Blatt veraltet
		db.update(sicherungEinstellungen)
			.set({ passwort: 'ANDER-ESPAS-SWORT-XXXXX-YYYYY-ZZZZZ' })
			.where(eq(sicherungEinstellungen.id, 1))
			.run();
		expect(notfallblattAktuell(db)).toBe(false);
	});

	it('Pflicht vor dem Abschluss nur in der Desktop-App', () => {
		const db = oeffneDatenbank(':memory:');
		delete process.env.RECHENSCHAFT_DESKTOP;
		expect(notfallblattFehlt(db)).toBeNull();
		process.env.RECHENSCHAFT_DESKTOP = '1';
		expect(notfallblattFehlt(db)).toMatch(/Notfallblatt/);
		bestaetigeNotfallblatt(db);
		expect(notfallblattFehlt(db)).toBeNull();
	});
});
