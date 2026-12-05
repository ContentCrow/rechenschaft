import { describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { istEingerichtet, richteEin } from './einrichtung';
import { firmen, nummernkreise, nutzer } from './db/schema';
import { aktiveModule } from '#lib/domain/module.js';

const daten = {
	firmenname: 'Testfirma',
	inhaberVorname: 'Erika',
	inhaberNachname: 'Muster',
	email: 'Erika@Example.org',
	passwort: 'ein-sehr-langes-passwort',
	naechsteRechnungsnummer: 89,
	naechsteKundennummer: 10032,
	kleinunternehmerSeit: '2023-01-01'
};

describe('Einrichtung', () => {
	it('richtet genau einmal ein, ohne Anmeldepasswort', async () => {
		const db = oeffneDatenbank(':memory:');
		expect(istEingerichtet(db)).toBe(false);
		await richteEin(db, daten);
		expect(istEingerichtet(db)).toBe(true);
		await expect(richteEin(db, daten)).rejects.toThrow();

		const n = db.select().from(nutzer).get()!;
		expect(n.email).toBe('erika@example.org');
		expect(n.passwortHash).toBe('!keine-anmeldung');

		const kreise = db.select().from(nummernkreise).all();
		expect(kreise.find((k) => k.dokumenttyp === 'rechnung')?.naechsteNr).toBe(89);
	});
});

describe('Voreinstellungen eines neuen Kontos', () => {
	it('schaltet Zeiten, To-dos, Notizen, Vereinbarungen, E-Rechnung und Artikel aus', async () => {
		const db = oeffneDatenbank(':memory:');
		await richteEin(db, daten);
		const f = db.select({ m: firmen.deaktivierteModule }).from(firmen).get()!;
		const aktiv = aktiveModule(f.m);
		expect([
			aktiv.zeiten,
			aktiv.todos,
			aktiv.notizen,
			aktiv.vereinbarungen,
			aktiv.erechnung
		]).toEqual([false, false, false, false, false]);
		expect([aktiv.angebote, aktiv.anlagen, aktiv.finanzierungen]).toEqual([true, true, true]);
	});
});
