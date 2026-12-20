import { afterEach, describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { firmen } from './db/schema';
import { richteEin } from './einrichtung';
import { protokolliere } from './protokoll';
import {
	anonymerText,
	baueMeldung,
	leseEingabe,
	meldungAlsText,
	RUECKMELDUNG_URL,
	sendeMeldung,
	vorschau,
	type Meldung
} from './rueckmeldung';

const formular = (felder: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(felder)) f.set(k, v);
	return f;
};

async function aufbau() {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'Erika Muster Design',
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: 'erika@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10001,
		kleinunternehmerSeit: '2023-01-01'
	});
	return { db, firmaId: db.select({ id: firmen.id }).from(firmen).get()!.id };
}

const hook = globalThis as { __rechenschaftSystem?: unknown };
afterEach(() => delete hook.__rechenschaftSystem);

describe('leseEingabe', () => {
	it('prüft Mindestlänge, Höchstlänge und E-Mail', () => {
		expect(leseEingabe(formular({ art: 'fehler', text: 'kurz' })).fehler).toMatch(
			/was passiert ist/
		);
		expect(leseEingabe(formular({ art: 'vorschlag', text: 'kurz' })).fehler).toMatch(/Vorschlag/);
		expect(leseEingabe(formular({ text: 'x'.repeat(5001) })).fehler).toMatch(/zu lang/);
		expect(leseEingabe(formular({ text: 'lang genug!', kontakt: 'keine-adresse' })).fehler).toMatch(
			/E-Mail/
		);
		const { eingabe, fehler } = leseEingabe(
			formular({
				art: 'unsinn',
				text: '  Abschluss bricht ab  ',
				mitDaten: 'on',
				kontakt: 'a@example.org'
			})
		);
		expect(fehler).toBeUndefined();
		expect(eingabe).toMatchObject({
			art: 'fehler',
			text: 'Abschluss bricht ab',
			kontext: '',
			kontakt: 'a@example.org',
			mitDaten: true,
			bis: undefined
		});
		// Ohne gültige Kennung aus dem Formular: neue Kennung
		expect(eingabe.id).toMatch(/^[0-9a-f-]{36}$/);
		const mit = leseEingabe(
			formular({ text: 'lang genug!', id: '00000000-0000-4000-8000-00000000000a', bis: '7' })
		).eingabe;
		expect([mit.id, mit.bis]).toEqual(['00000000-0000-4000-8000-00000000000a', 7]);
		expect(leseEingabe(formular({ text: 'lang genug!', id: '../x', bis: '-1' })).eingabe.bis).toBe(
			undefined
		);
	});
});

describe('Vorschau und Sendung', () => {
	it('gesendet wird genau der Protokollstand der Vorschau, mit derselben Kennung', async () => {
		const { db, firmaId } = await aufbau();
		protokolliere(db, { quelle: 'server', meldung: 'Error: vor der Vorschau' });
		const v = vorschau(db, firmaId);
		protokolliere(db, { quelle: 'server', meldung: 'Error: nach der Vorschau' });
		const id = '00000000-0000-4000-8000-00000000000b';
		const m = baueMeldung(db, firmaId, {
			art: 'fehler',
			text: 'Fehler beim Speichern',
			kontext: '',
			kontakt: '',
			mitDaten: true,
			bis: v.bis,
			id
		});
		expect(m.id).toBe(id);
		expect(m.protokoll).toBe(v.protokoll);
		expect(m.protokoll).not.toContain('nach der Vorschau');
	});
});

describe('baueMeldung', () => {
	it('anonymisiert Text, Systemdaten und Protokoll; die Kontaktadresse bleibt', async () => {
		const { db, firmaId } = await aufbau();
		hook.__rechenschaftSystem = () => ({
			angaben: { Betriebssystem: 'win32 10.0.26300', Datenordner: 'C:\\Users\\erika-pc\\AppData' },
			geheim: ['erika-pc', 'ERIKAS-LAPTOP']
		});
		protokolliere(db, {
			quelle: 'server',
			pfad: 'POST /rechnungen/1',
			status: 500,
			meldung:
				'Error: Kunde erika@example.org fehlt auf ERIKAS-LAPTOP\n    at C:\\Users\\erika-pc\\x.js:1:2'
		});
		const m = baueMeldung(db, firmaId, {
			art: 'fehler',
			text: 'Bei Erika Muster Design geht nichts',
			kontext: 'IBAN DE89 3704 0044 0532 0130 00 eingegeben',
			kontakt: 'erika@example.org',
			mitDaten: true,
			id: '00000000-0000-4000-8000-000000000001',
			bis: 1
		});
		expect(m.text).toBe('Bei ‹Firma› geht nichts');
		expect(m.kontext).toBe('IBAN ‹IBAN› eingegeben');
		expect(m.kontakt).toBe('erika@example.org');
		expect(m.system).toMatchObject({
			Betriebssystem: 'win32 10.0.26300',
			Datenordner: 'C:\\Users\\‹Nutzer›\\AppData'
		});
		expect(m.system!['Datenbank-Stand']).toMatch(/^\d+ Migrationen$/);
		expect(m.protokoll).toContain('POST /rechnungen/1');
		const gesendet = JSON.stringify({ ...m, kontakt: '' });
		for (const geheim of ['erika@example.org', 'erika-pc', 'ERIKAS-LAPTOP', 'Muster'])
			expect(gesendet).not.toContain(geheim);
	});

	it('Vorschläge und Meldungen ohne Häkchen enthalten weder System noch Protokoll', async () => {
		const { db, firmaId } = await aufbau();
		protokolliere(db, { quelle: 'server', meldung: 'Error: x' });
		const basis = {
			id: '00000000-0000-4000-8000-000000000002',
			text: 'Bitte wiederkehrende Rechnungen',
			kontext: '',
			kontakt: '',
			mitDaten: true
		};
		const vorschlag = baueMeldung(db, firmaId, { ...basis, art: 'vorschlag' });
		const ohne = baueMeldung(db, firmaId, { ...basis, art: 'fehler', mitDaten: false });
		for (const m of [vorschlag, ohne]) {
			expect(m.system).toBeUndefined();
			expect(m.protokoll).toBeUndefined();
		}
		expect(meldungAlsText(vorschlag)).toMatch(
			/^Rechenschaft – Vorschlag\nBitte an info@rechenschaft.org/
		);
	});
});

describe('anonymerText', () => {
	it('zeigt den eigenen Text genau so, wie er gesendet wird', async () => {
		const { db, firmaId } = await aufbau();
		const eigener = {
			text: 'Bei Erika Muster Design geht nichts',
			kontext: 'Herr Unbekannt zahlte 120 €'
		};
		const v = anonymerText(db, firmaId, eigener);
		expect(v.text).toBe('Bei ‹Firma› geht nichts');
		// Was der Filter nicht kennt, bleibt sichtbar stehen: Darum muss die Person selbst prüfen
		expect(v.kontext).toBe('Herr Unbekannt zahlte 120 €');
		const m = baueMeldung(db, firmaId, {
			...eigener,
			art: 'fehler',
			kontakt: '',
			mitDaten: false,
			id: '00000000-0000-4000-8000-000000000009'
		});
		expect({ text: m.text, kontext: m.kontext }).toEqual(v);
	});
});

describe('sendeMeldung', () => {
	const meldung: Meldung = {
		format: 1,
		id: '00000000-0000-4000-8000-000000000003',
		art: 'vorschlag',
		app: 'test',
		text: 'Text',
		kontext: '',
		kontakt: ''
	};
	const antwort = (status: number, body: unknown) =>
		Promise.resolve(
			new Response(JSON.stringify(body), {
				status,
				headers: { 'content-type': 'application/json' }
			})
		);

	it('sendet JSON an rechenschaft.org', async () => {
		let gesehen: { url: string; init: RequestInit } | undefined;
		const r = await sendeMeldung(meldung, (url, init) => {
			gesehen = { url, init };
			return antwort(200, { ok: true });
		});
		expect(r).toEqual({ ok: true });
		expect(gesehen!.url).toBe(RUECKMELDUNG_URL);
		expect(JSON.parse(String(gesehen!.init.body))).toEqual(meldung);
	});

	it('meldet Ablehnung, Überlastung, Netzfehler und Zeitüberschreitung verständlich', async () => {
		expect(
			await sendeMeldung(meldung, () => antwort(400, { ok: false, fehler: 'Zu kurz.' }))
		).toEqual({
			ok: false,
			fehler: 'Zu kurz.'
		});
		expect(
			(await sendeMeldung(meldung, () => antwort(429, {}))) as { fehler: string }
		).toMatchObject({
			fehler: expect.stringMatching(/zu viele/)
		});
		expect(
			await sendeMeldung(meldung, () => Promise.reject(new TypeError('fetch failed')))
		).toMatchObject({ ok: false, fehler: expect.stringMatching(/nicht erreichbar/) });
		const haengt = (_u: string, init: RequestInit) =>
			new Promise<Response>((_, nein) =>
				init.signal!.addEventListener('abort', () => nein(init.signal!.reason))
			);
		expect(await sendeMeldung(meldung, haengt, 20)).toMatchObject({
			ok: false,
			fehler: expect.stringMatching(/nicht rechtzeitig/)
		});
	});
});
