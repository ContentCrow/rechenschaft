import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oeffneDatenbank, type DB } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { dateien, firmen, kunden, nutzer } from './db/schema';
import { erfasseZahlung, erstelleEntwurf, speichereEntwurf } from './rechnungen';
import { schliesseRechnungAb } from './abschluss';
import { leseDatei, speichereDatei } from './dateien';
import { istLeer, vollExport } from './vollexport';
import { kennzahlen } from './kennzahlen';
import { pruefeQuellordner, uebernehmeOrdner } from './uebernahme';
import { parsePositionen } from '#lib/domain/rechnung.js';

const einrichtung = {
	firmenname: 'Beispiel GmbH',
	inhaberVorname: 'Erika',
	inhaberNachname: 'Muster',
	email: 'erika@example.org',
	passwort: 'x'.repeat(12),
	naechsteRechnungsnummer: 1,
	naechsteKundennummer: 10000,
	kleinunternehmerSeit: '2023-01-01'
};

async function instanz(ordner: string) {
	const db = oeffneDatenbank(join(ordner, 'rechenschaft.db'));
	await richteEin(db, einrichtung);
	return { db, nutzerId: db.select().from(nutzer).get()!.id };
}

/** Quelle wie ein Docker-Datenordner: Rechnung mit E-Rechnung, Teilzahlung, Logo. */
async function quelle() {
	const ordner = mkdtempSync(join(tmpdir(), 'rs-quelle-'));
	const { db, nutzerId } = await instanz(ordner);
	db.update(firmen)
		.set({
			strasse: 'Musterweg 1',
			plz: '12345',
			ort: 'Musterstadt',
			iban: 'DE89 3704 0044 0532 0130 00',
			telefon: '01234 5678',
			steuernummer: '123/456/78901',
			deaktivierteModule: null
		})
		.run();
	const kundeId = db
		.insert(kunden)
		.values({
			firmaId: 1,
			nummer: '10001',
			typ: 'firma',
			firmenname: 'Kundin AG',
			strasse: 'Allee 2',
			plz: '12345',
			ort: 'Musterstadt',
			email: 'buchhaltung@example.org'
		})
		.returning()
		.get().id;
	const e = erstelleEntwurf(db, 1, nutzerId);
	const { positionen } = parsePositionen(
		[
			{
				artikelId: null,
				artikelnummer: '',
				bezeichnung: 'Beratung',
				beschreibung: '',
				menge: '3',
				einheitName: 'Std.',
				einheitCode: 'HUR',
				preis: '100',
				rabatt: ''
			}
		],
		true
	);
	speichereEntwurf(db, 1, e.id, {
		kundeId,
		rechnungsdatum: '2026-10-05',
		leistungVon: '2026-10-01',
		leistungBis: '2026-10-01',
		zahlungsbedingungId: 1,
		titel: 'Rechnung',
		einleitung: '',
		schlusstext: '',
		positionen,
		eRechnung: true
	});
	expect(schliesseRechnungAb(db, ordner, 1, e.id, nutzerId).ok).toBe(true);
	erfasseZahlung(db, 1, e.id, { datum: '2026-10-20', betragCent: 10000, notiz: '' }, nutzerId);
	speichereDatei(db, ordner, {
		firmaId: 1,
		besitzerTyp: 'firma',
		besitzerId: 1,
		art: 'logo',
		inhalt: Buffer.from('PNG-Beispiel'),
		name: 'logo.png',
		mime: 'image/png'
	});
	db.$client.close();
	return ordner;
}

const hashVon = (pfad: string) => createHash('sha256').update(readFileSync(pfad)).digest('hex');

// Migriert und kopiert echte Dateien – unter Last (parallele Tests) länger als die Standardgrenze
describe('Übernahme eines Datenordners', { timeout: 30_000 }, () => {
	it('übernimmt alles, Kennzahlen gleich, Quelle unverändert, kein zweites Mal', async () => {
		const q = await quelle();
		const vorher = hashVon(join(q, 'rechenschaft.db'));
		const zielOrdner = mkdtempSync(join(tmpdir(), 'rs-ziel-'));
		const pruefung = pruefeQuellordner(zielOrdner, q);
		expect(pruefung.fehler).toEqual([]);
		expect(pruefung.firmen).toMatchObject([{ id: 1, name: 'Beispiel GmbH', rechnungen: 1 }]);
		// Die Klartext-Kopie zum Prüfen lag im Datenverzeichnis und ist wieder weg
		expect(readdirSync(join(zielOrdner, 'uebernahme-tmp'))).toEqual([]);

		const ziel = await instanz(zielOrdner);
		const r = uebernehmeOrdner(ziel.db, zielOrdner, 1, q, ziel.nutzerId);
		expect(r.tabellen.rechnungen).toBe(1);
		expect(kennzahlen(ziel.db, 1)).toEqual(r.kennzahlen);
		expect(r.kennzahlen.offenePostenCent).toBe(20000);
		expect(r.kennzahlen.dateien.anzahl).toBe(2); // XRechnung und Logo
		// Dateien liegen im Ziel und sind lesbar wie im Original
		for (const d of ziel.db.select().from(dateien).all())
			expect(leseDatei(ziel.db, zielOrdner, d.id).unveraendert).toBe(true);
		expect(hashVon(join(q, 'rechenschaft.db'))).toBe(vorher);
		expect(existsSync(join(zielOrdner, 'uebernahme-tmp'))).toBe(true); // Elternordner bleibt, leer
		expect(() => uebernehmeOrdner(ziel.db, zielOrdner, 1, q, ziel.nutzerId)).toThrow(/doppelt/);
	});

	it('beschädigtes Original: nichts übernommen, Ziel bleibt leer', async () => {
		const q = await quelle();
		const db = oeffneDatenbank(join(q, 'rechenschaft.db'));
		const logo = db
			.select()
			.from(dateien)
			.all()
			.find((d) => d.art === 'logo')!;
		db.$client.close();
		writeFileSync(join(q, logo.pfad), 'verändert');

		const zielOrdner = mkdtempSync(join(tmpdir(), 'rs-ziel-'));
		const ziel = await instanz(zielOrdner);
		expect(() => uebernehmeOrdner(ziel.db, zielOrdner, 1, q, ziel.nutzerId)).toThrow(/Prüfsumme/);
		expect(istLeer(ziel.db, 1)).toBe(true);
		expect(ziel.db.select().from(dateien).all()).toHaveLength(0);
	});

	it('Vollexport v2 trägt Prüfsummen und Kennzahlen; der Import gleicht sie ab', async () => {
		const q = await quelle();
		const db: DB = oeffneDatenbank(join(q, 'rechenschaft.db'));
		const { manifest } = vollExport(db, q, 1);
		expect(manifest.version).toBe(2);
		expect(Object.values(manifest.hashes!)).toHaveLength(2);
		expect(manifest.kennzahlen).toEqual(kennzahlen(db, 1));
	});

	it('erkennt fehlende, verschlüsselte und neuere Quellen', async () => {
		const leer = mkdtempSync(join(tmpdir(), 'rs-leer-'));
		const basis = mkdtempSync(join(tmpdir(), 'rs-ziel-'));
		expect(pruefeQuellordner(basis, leer).fehler[0]).toMatch(/keine rechenschaft\.db/);
		writeFileSync(join(leer, 'rechenschaft.db'), Buffer.alloc(4096, 7));
		expect(pruefeQuellordner(basis, leer).fehler[0]).toMatch(/verschlüsselt/);
		const q = await quelle();
		const db = oeffneDatenbank(join(q, 'rechenschaft.db'));
		db.$client
			.prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
			.run('zukunft', Date.now() + 1e9);
		db.$client.close();
		expect(pruefeQuellordner(basis, q).fehler.join(' ')).toMatch(/neueren Rechenschaft-Version/);
	});
});
