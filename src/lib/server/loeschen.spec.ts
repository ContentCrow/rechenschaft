import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oeffneDatenbank, type DB } from './db/oeffnen';
import { richteEin, istEingerichtet } from './einrichtung';
import { legeDemoNutzerAn } from './demodaten';
import { loescheKonto, setzeDatenZurueck } from './loeschen';
import { TABELLEN } from './vollexport';
import { firmen, nutzer, sicherungEinstellungen, sicherungsZiele } from './db/schema';

/** Protokollzeilen wie aus dem Serverbetrieb (Tabellen bleiben im Schema, z. B. nach einer Übernahme). */
const protokolliereAnmeldung = (db: DB, a: { email: string; nutzerId: number; ergebnis: string }) =>
	db.$client
		.prepare('INSERT INTO anmeldungen (zeit, email, nutzer_id, ergebnis) VALUES (?, ?, ?, ?)')
		.run(Date.now(), a.email, a.nutzerId, a.ergebnis);
const protokolliereFehler = (db: DB, f: { pfad: string; status: number; meldung: string }) =>
	db.$client
		.prepare('INSERT INTO fehlerprotokoll (zeit, pfad, status, meldung) VALUES (?, ?, ?, ?)')
		.run(Date.now(), f.pfad, f.status, f.meldung);

const zahl = (db: DB, sql: string, ...p: unknown[]) =>
	(db.$client.prepare(sql).get(...p) as { n: number }).n;

/** Zeilen je Firmentabelle für eine Firma */
function zeilen(db: DB, firmaId: number) {
	return Object.fromEntries(
		TABELLEN.map((t) => [
			t.name,
			zahl(db, `SELECT count(*) AS n FROM "${t.name}" WHERE ${t.filter}`, firmaId)
		])
	);
}

function alleDateien(ordner: string): string[] {
	if (!existsSync(ordner)) return [];
	return readdirSync(ordner, { recursive: true, withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => e.name);
}

async function aufbau() {
	const db = oeffneDatenbank(':memory:');
	const basis = mkdtempSync(join(tmpdir(), 'rs-loeschen-'));
	await richteEin(db, {
		firmenname: 'Eigene Firma',
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: 'erika@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10001,
		kleinunternehmerSeit: '2023-01-01'
	});
	return { db, basis };
}

describe('Demo-Nutzer', () => {
	it('legt eine eigene Firma mit Daten und Dokumenten an', async () => {
		const { db, basis } = await aufbau();
		const { firmaId, nutzerId } = await legeDemoNutzerAn(db, basis, {
			name: 'Demo Nutzer',
			email: 'demo@example.org',
			passwort: 'demo-passwort-123'
		});
		const z = zeilen(db, firmaId);
		expect(z.kunden).toBe(6);
		expect(z.rechnungen).toBeGreaterThanOrEqual(14);
		expect(z.angebote).toBe(2);
		expect(z.ausgaben).toBe(6);
		expect(z.dateien).toBeGreaterThanOrEqual(8);
		expect(z.notizen).toBe(3);
		expect(z.zeiten).toBe(5);
		expect(
			db
				.select()
				.from(nutzer)
				.all()
				.find((n) => n.id === nutzerId)?.rolle
		).toBe('nutzer');
		// E-Rechnung ausgestellt und empfangen
		expect(
			zahl(
				db,
				'SELECT count(*) AS n FROM rechnungen WHERE firma_id = ? AND xml_datei_id IS NOT NULL',
				firmaId
			)
		).toBe(1);
		expect(
			zahl(
				db,
				"SELECT count(*) AS n FROM dateien WHERE firma_id = ? AND mime = 'application/xml' AND besitzer_typ = 'ausgabe'",
				firmaId
			)
		).toBe(1);
		// eigene Firma unberührt
		expect(zeilen(db, 1).rechnungen).toBe(0);
		await expect(
			legeDemoNutzerAn(db, basis, {
				name: 'X',
				email: 'demo@example.org',
				passwort: 'x'.repeat(12)
			})
		).rejects.toThrow(/bereits vergeben/);
	});
});

describe('Daten zurücksetzen und Konto löschen', () => {
	it('Zurücksetzen löscht alle Daten der Firma, lässt Konto, Protokolle und andere Firmen', async () => {
		const { db, basis } = await aufbau();
		// eigene Firma mit Daten füllen: dafür die Demo-Daten in Firma 1 „umhängen“ geht nicht –
		// stattdessen zwei Demo-Firmen anlegen und eine davon zurücksetzen
		const a = await legeDemoNutzerAn(db, basis, {
			name: 'A',
			email: 'a@example.org',
			passwort: 'x'.repeat(12)
		});
		const b = await legeDemoNutzerAn(db, basis, {
			name: 'B',
			email: 'b@example.org',
			passwort: 'x'.repeat(12)
		});
		protokolliereAnmeldung(db, { email: 'a@example.org', nutzerId: a.nutzerId, ergebnis: 'ok' });
		const vorherB = zeilen(db, b.firmaId);
		mkdirSync(join(basis, 'update'), { recursive: true });
		writeFileSync(join(basis, 'update', 'vor-v0.1.0-1.db'), 'Kopie');
		writeFileSync(join(basis, 'update', 'version'), 'v0.1.0');

		setzeDatenZurueck(db, basis, a.firmaId);

		const z = zeilen(db, a.firmaId);
		for (const t of [
			'kunden',
			'rechnungen',
			'angebote',
			'ausgaben',
			'anlagen',
			'finanzierungen',
			'notizen',
			'todos',
			'zeiten',
			'dateien',
			'aktivitaeten',
			'artikel'
		])
			expect(z[t], t).toBe(0);
		// Grundausstattung neu
		expect(z.nummernkreise).toBe(5);
		expect(z.vorlagen).toBe(1);
		const f = db
			.select()
			.from(firmen)
			.all()
			.find((x) => x.id === a.firmaId)!;
		expect(f).toMatchObject({ strasse: '', iban: '', steuernummer: '' });
		// Konto und Protokoll bleiben, andere Firma unverändert
		expect(
			db
				.select()
				.from(nutzer)
				.all()
				.some((n) => n.id === a.nutzerId)
		).toBe(true);
		expect(zahl(db, 'SELECT count(*) AS n FROM anmeldungen')).toBe(1);
		expect(zeilen(db, b.firmaId)).toEqual(vorherB);
		// Datenbank-Kopien gelöscht, Versionsdatei des Update-Skripts nicht
		expect(existsSync(join(basis, 'update', 'vor-v0.1.0-1.db'))).toBe(false);
		expect(existsSync(join(basis, 'update', 'version'))).toBe(true);
	});

	it('Konto löschen entfernt Firma, Nutzer, Dateien und Protokolle; zuletzt ist die Instanz leer', async () => {
		const { db, basis } = await aufbau();
		const demo = await legeDemoNutzerAn(db, basis, {
			name: 'D',
			email: 'd@example.org',
			passwort: 'x'.repeat(12)
		});
		const dateienVorher = alleDateien(join(basis, 'dateien')).length;
		expect(dateienVorher).toBeGreaterThan(0);
		protokolliereAnmeldung(db, { email: 'd@example.org', nutzerId: demo.nutzerId, ergebnis: 'ok' });
		protokolliereAnmeldung(db, { email: 'erika@example.org', nutzerId: 1, ergebnis: 'ok' });
		protokolliereFehler(db, { pfad: '/x', status: 500, meldung: 'Test' });

		const r1 = loescheKonto(db, basis, demo.firmaId);
		expect(r1.instanzLeer).toBe(false);
		expect(Object.values(zeilen(db, demo.firmaId)).every((n) => n === 0)).toBe(true);
		expect(
			db
				.select()
				.from(nutzer)
				.all()
				.map((n) => n.email)
		).toEqual(['erika@example.org']);
		expect(zahl(db, "SELECT count(*) AS n FROM anmeldungen WHERE email = 'd@example.org'")).toBe(0);
		expect(alleDateien(join(basis, 'dateien'))).toEqual([]);
		// Protokolle der anderen bleiben, solange es sie gibt
		expect(zahl(db, 'SELECT count(*) AS n FROM fehlerprotokoll')).toBe(1);

		const r2 = loescheKonto(db, basis, 1);
		expect(r2.instanzLeer).toBe(true);
		expect(istEingerichtet(db)).toBe(false);
		for (const t of [
			...TABELLEN.map((t) => t.name),
			'nutzer',
			'sitzungen',
			'anmeldungen',
			'fehlerprotokoll',
			'push_abos',
			'benachrichtigungen'
		])
			expect(zahl(db, `SELECT count(*) AS n FROM "${t}"`), t).toBe(0);
	});

	it('Zurücksetzen und Konto löschen lassen keine Kopien und Zugangsdaten zurück', async () => {
		const { db, basis } = await aufbau();
		const lege = (pfad: string) => {
			mkdirSync(dirname(join(basis, pfad)), { recursive: true });
			writeFileSync(join(basis, pfad), 'x');
		};
		const kopien = [
			'vor-wiederherstellung-2026-12-01/rechenschaft.db',
			'export-stand-abc/rechenschaft.db',
			'sicherung-stand/rechenschaft.db',
			'sicherung-probe/rechenschaft.db'
		];
		const zugang = ['sicherung-ssh/known_hosts', 'sicherung-cache/x', 'wiederhergestellt.json'];
		[...kopien, ...zugang, 'schluessel.bin'].forEach(lege);
		db.insert(sicherungsZiele)
			.values({ art: 'ordner', name: 'Platte', adresse: 'X:\\Sicherung' })
			.run();
		db.insert(sicherungEinstellungen)
			.values({ id: 1, passwort: 'geheim' })
			.onConflictDoNothing()
			.run();

		setzeDatenZurueck(db, basis, 1);
		for (const k of kopien) expect(existsSync(join(basis, k)), k).toBe(false);
		// Die Datensicherung bleibt nach dem Zurücksetzen eingerichtet
		expect(db.select().from(sicherungsZiele).all()).toHaveLength(1);
		expect(existsSync(join(basis, zugang[0]))).toBe(true);

		kopien.forEach(lege);
		loescheKonto(db, basis, 1);
		for (const k of [...kopien, ...zugang]) expect(existsSync(join(basis, k)), k).toBe(false);
		expect(existsSync(join(basis, 'schluessel.bin'))).toBe(true);
		expect(db.select().from(sicherungsZiele).all()).toEqual([]);
		expect(db.select().from(sicherungEinstellungen).all()).toEqual([]);
	});
});
