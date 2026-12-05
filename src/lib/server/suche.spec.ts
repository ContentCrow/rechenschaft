import { expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { kunden, rechnungen } from './db/schema';
import { globaleSuche } from './suche';
import { speichereFinanzierung } from './finanzierungen';

it('findet Kunden über die Adresse und deren Rechnungen, gruppiert mit Details', async () => {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'X',
		inhaberVorname: '',
		inhaberNachname: '',
		email: 'x@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const k = db
		.insert(kunden)
		.values({
			firmaId: 1,
			nummer: '10000',
			typ: 'privat',
			vorname: 'Steffy',
			nachname: 'Claas',
			strasse: 'Baschnagelhof',
			plz: '79837',
			ort: 'Häusern',
			email: 'b@example.org'
		})
		.returning()
		.get();
	db.insert(rechnungen)
		.values({
			firmaId: 1,
			nummer: '0001',
			status: 'bezahlt',
			kundeId: k.id,
			rechnungsdatum: '2023-10-20',
			summeBruttoCent: 19000,
			quelle: 'import'
		})
		.run();
	speichereFinanzierung(
		db,
		'/tmp',
		1,
		null,
		{ datum: '2025-02-03', art: 'entnahme', betragCent: 100, beschreibung: 'Basch-Test' },
		[],
		null
	);

	expect(globaleSuche(db, 1, 'b')).toEqual([]);
	const g = globaleSuche(db, 1, 'basch');
	expect(g.map((x) => x.typ)).toEqual(['kunde', 'rechnung', 'finanzierung']);
	expect(g[0].treffer[0]).toMatchObject({
		titel: 'Steffy Claas',
		untertitel: 'Kunden-Nr. 10000',
		href: `/kunden/${k.id}`
	});
	expect(g[0].treffer[0].details).toContainEqual(['Adresse', 'Baschnagelhof\n79837 Häusern']);
	expect(g[1].treffer[0]).toMatchObject({
		titel: 'Rechnungs-Nr. 0001',
		untertitel: 'Steffy Claas'
	});
	expect(g[1].treffer[0].details).toContainEqual(['Betrag', '190,00 €']);
	expect(g[1].ziel).toBe('Zur Rechnung');
	expect(g[2].treffer[0].details).toContainEqual(['Betrag', '-1,00 €']);
});
