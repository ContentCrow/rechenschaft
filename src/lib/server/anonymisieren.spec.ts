import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { oeffneDatenbank } from './db/oeffnen';
import { firmen, kunden } from './db/schema';
import { richteEin } from './einrichtung';
import { anonymisiere, bekannteAngaben, type Bekannt } from './anonymisieren';

describe('anonymisiere – bekannte Angaben', () => {
	const bekannt: Bekannt[] = [
		{ wert: 'Erika Muster', art: 'Name' },
		{ wert: 'Muster', art: 'Name' },
		{ wert: 'Beispiel GmbH', art: 'Kunde' },
		{ wert: 'Ulm', art: 'Adresse' },
		{ wert: 'DE89370400440532013000', art: 'Bank' },
		{ wert: 'de', art: 'Name' }, // zu allgemein, bleibt
		{ wert: '123', art: 'Adresse' } // nur Ziffern, zu kurz
	];

	it('ersetzt längere Werte zuerst und ohne Groß-/Kleinschreibung', () => {
		expect(anonymisiere('Rechnung an Erika Muster und beispiel gmbh', bekannt)).toBe(
			'Rechnung an ‹Name› und ‹Kunde›'
		);
	});

	it('ersetzt nur ganze Wörter', () => {
		expect(anonymisiere('Ulmer Straße in Ulm, Mustermann', bekannt)).toBe(
			'Ulmer Straße in ‹Adresse›, Mustermann'
		);
	});

	it('findet eine IBAN auch in Vierergruppen', () => {
		expect(anonymisiere('IBAN DE89 3704 0044 0532 0130 00 ungültig', bekannt)).toBe(
			'IBAN ‹IBAN› ungültig'
		);
	});

	it('lässt zu allgemeine und zu kurze Werte stehen', () => {
		expect(anonymisiere('de-DE Zeile 123', bekannt)).toBe('de-DE Zeile 123');
	});
});

describe('anonymisiere – allgemeine Muster', () => {
	const a = (t: string) => anonymisiere(t, []);

	it('E-Mail-Adressen', () => {
		expect(a('Mail an jemand.anders@example.org fehlgeschlagen')).toBe(
			'Mail an ‹E-Mail› fehlgeschlagen'
		);
	});

	it('Benutzerordner in Pfaden', () => {
		expect(a('C:\\Users\\erika\\AppData\\Roaming\\Rechenschaft\\daten')).toBe(
			'C:\\Users\\‹Nutzer›\\AppData\\Roaming\\Rechenschaft\\daten'
		);
		expect(a('file:///C:/Users/erika/x.pdf')).toBe('file:///C:/Users/‹Nutzer›/x.pdf');
		expect(a('/home/erika/.config/Rechenschaft')).toBe('/home/‹Nutzer›/.config/Rechenschaft');
		expect(a('/Users/erika/Library')).toBe('/Users/‹Nutzer›/Library');
	});

	it('USt-IdNr. und Steuernummer', () => {
		expect(a('USt DE123456789, StNr 12/345/67890')).toBe('USt ‹USt-IdNr›, StNr ‹Steuernummer›');
	});

	it('Telefonnummern, aber keine Zeiten, Größen, Rechnungsnummern oder Stack-Zeilen', () => {
		expect(a('Tel. +49 30 1234567 oder 030/1234567')).toBe('Tel. ‹Telefon› oder ‹Telefon›');
		const technisch =
			'2026-11-23 14:05:01  500  /rechnungen/17\n    at x (app://rechenschaft/_app/immutable/chunks/0123456.js:12:3456)\n    PDF 56266 B, Rechnung 0089';
		expect(a(technisch)).toBe(technisch);
	});
});

describe('bekannteAngaben', () => {
	it('sammelt Firma, Nutzer und Kunden der Firma', async () => {
		const db = oeffneDatenbank(':memory:');
		await richteEin(db, {
			firmenname: 'Eigene Firma Muster',
			inhaberVorname: 'Erika',
			inhaberNachname: 'Muster',
			email: 'erika@example.org',
			passwort: 'x'.repeat(12),
			naechsteRechnungsnummer: 1,
			naechsteKundennummer: 10001,
			kleinunternehmerSeit: '2023-01-01'
		});
		const firmaId = db.select({ id: firmen.id }).from(firmen).get()!.id;
		db.update(firmen)
			.set({ iban: 'DE89370400440532013000', strasse: 'Musterweg 1' })
			.where(eq(firmen.id, firmaId))
			.run();
		db.insert(kunden)
			.values({
				firmaId,
				nummer: '10001',
				typ: 'privat',
				vorname: 'Max',
				nachname: 'Beispielmann',
				email: 'max@example.org'
			})
			.run();

		const werte = bekannteAngaben(db, firmaId).map((b) => b.wert);
		expect(werte).toEqual(
			expect.arrayContaining([
				'Eigene Firma Muster',
				'Erika Muster',
				'Musterweg 1',
				'DE89370400440532013000',
				'Max Beispielmann',
				'max@example.org'
			])
		);
		const text = anonymisiere(
			'Fehler bei Max Beispielmann (Musterweg 1) für Eigene Firma Muster',
			bekannteAngaben(db, firmaId)
		);
		expect(text).toBe('Fehler bei ‹Kunde› (‹Adresse›) für ‹Firma›');
	});
});
