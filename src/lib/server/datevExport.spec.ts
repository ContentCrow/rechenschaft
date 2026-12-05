import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { ausgaben, finanzierungen, kunden, rechnungen, zahlungen } from './db/schema';
import { datevBuchungen, speichereDatevEinstellungen, datevExport } from './datevExport';
import {
	alsCp1252,
	belegfeld,
	buchungsstapel,
	datevEinstellungen,
	kontoFuer
} from '#lib/domain/datev.js';

async function aufbau() {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'Muster',
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: 'e@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const kundeId = db
		.insert(kunden)
		.values({ firmaId: 1, nummer: '10001', typ: 'firma', firmenname: 'Kunde GmbH' })
		.returning()
		.get().id;
	const r = db
		.insert(rechnungen)
		.values({
			firmaId: 1,
			kundeId,
			nummer: 'RE-2025-001',
			status: 'bezahlt',
			rechnungsdatum: '2025-03-01',
			summeNettoCent: 50000,
			summeSteuerCent: 0,
			summeBruttoCent: 50000
		} as never)
		.returning()
		.get();
	db.insert(zahlungen).values({ rechnungId: r.id, datum: '2025-03-10', betragCent: 50000 }).run();
	db.insert(ausgaben)
		.values({
			firmaId: 1,
			nummer: '001',
			empfaenger: 'Hoster; „AG“',
			beschreibung: 'Webhosting',
			belegdatum: '2025-04-01',
			zahlungsdatum: '2025-04-02',
			betragNettoCent: 1200,
			steuersatzHundertstel: 1900,
			betragBruttoCent: 1428,
			kategorie: 'software'
		})
		.run();
	db.insert(ausgaben)
		.values({
			firmaId: 1,
			nummer: '002',
			empfaenger: 'Post',
			belegdatum: '2025-05-01',
			zahlungsdatum: '2025-05-01',
			betragNettoCent: 95,
			steuersatzHundertstel: 0,
			betragBruttoCent: 95
		})
		.run();
	db.insert(finanzierungen)
		.values({ firmaId: 1, datum: '2025-06-01', art: 'entnahme', betragCent: 10000 })
		.run();
	return db;
}

describe('DATEV-Export', () => {
	it('bucht Einnahmen, Ausgaben und Privatentnahmen nach Zahlungsdatum (SKR03, Kleinunternehmer)', async () => {
		const db = await aufbau();
		const e = datevEinstellungen({ berater: '1001', mandant: '1', skr: '03' });
		const { buchungen, hinweise } = datevBuchungen(db, 1, 2025, e);
		expect(buchungen.map((b) => [b.datum, b.konto, b.gegenkonto, b.cent, b.bu ?? ''])).toEqual([
			['2025-03-10', '1200', '8195', 50000, ''], // Erlöse KU bis 2025
			['2025-04-02', '4806', '1200', 1428, ''], // Kleinunternehmer: kein Vorsteuerschlüssel
			['2025-05-01', '4900', '1200', 95, ''], // ohne Kategorie → sonstige
			['2025-06-01', '1800', '1200', 10000, '']
		]);
		expect(hinweise.join(' ')).toMatch(/1 Ausgaben ohne Kategorie/);
	});

	it('SKR04 und eigene Konten', () => {
		const e = datevEinstellungen({
			berater: '1001',
			mandant: '1',
			skr: '04',
			konten: { geld: '1810', porto: 'x' }
		});
		expect([kontoFuer(e, 'geld'), kontoFuer(e, 'porto'), kontoFuer(e, 'erloeseKu')]).toEqual([
			'1810',
			'6800',
			'4184'
		]);
	});

	it('schreibt Header (31 Felder), 125 Spalten, TTMM, Komma-Beträge und Windows-1252', () => {
		const csv = buchungsstapel(
			{
				berater: '1001',
				mandant: '1',
				skr: '03',
				jahr: 2025,
				bezeichnung: 'Test',
				erzeugt: new Date(2025, 0, 2, 3, 4, 5, 6)
			},
			[
				{
					cent: 1428,
					seite: 'S',
					konto: '4806',
					gegenkonto: '1200',
					datum: '2025-04-02',
					beleg: 'RE_2025 #1',
					text: 'Hoster; „AG“\nzweite'
				}
			]
		);
		const [kopf, spalten, zeile] = csv.split('\r\n');
		expect(kopf.split(';')).toHaveLength(31);
		expect(kopf.startsWith('"EXTF";700;21;"Buchungsstapel";13;20250102030405006;')).toBe(true);
		expect(spalten.split(';')).toHaveLength(125);
		const f = zeile.split(';');
		expect(f).toHaveLength(125);
		expect([f[0], f[1], f[6], f[7], f[9], f[10], f[13]]).toEqual([
			'14,28',
			'"S"',
			'4806',
			'1200',
			'0204',
			'"RE20251"', // nur erlaubte Zeichen im Belegfeld 1
			'"Hoster „AG“ zweite"' // kein Semikolon, kein Zeilenumbruch
		]);
		expect(belegfeld('RE_2025 #1')).toBe('RE20251');
		const bytes = alsCp1252('€„“ä–');
		expect([...bytes]).toEqual([0x80, 0x84, 0x93, 0xe4, 0x96]);
	});

	it('ZIP enthält Buchungsstapel und LIESMICH', async () => {
		const db = await aufbau();
		expect(() => datevExport(db, mkdtempSync(join(tmpdir(), 'rs-dv-')), 1, 2025)).toThrow(
			/Beraternummer/
		);
		speichereDatevEinstellungen(
			db,
			1,
			datevEinstellungen({ berater: '1001', mandant: '1', skr: '03' })
		);
		const r = datevExport(db, mkdtempSync(join(tmpdir(), 'rs-dv-')), 1, 2025);
		expect(r.buchungen).toBe(4);
		const zip = r.zip.toString('latin1');
		expect(zip).toContain('Belege_2025/DATEV/EXTF_Buchungsstapel_2025.csv');
		expect(zip).toContain('Belege_2025/DATEV/LIESMICH.txt');
		if (process.env.DATEV_PRUEF_DATEI) {
			const e = datevEinstellungen({ berater: '1001', mandant: '1', skr: '03' });
			const csv = buchungsstapel(
				{
					berater: e.berater,
					mandant: e.mandant,
					skr: e.skr,
					jahr: 2025,
					bezeichnung: 'Rechenschaft EÜR 2025',
					erzeugt: new Date()
				},
				datevBuchungen(db, 1, 2025, e).buchungen
			);
			writeFileSync(process.env.DATEV_PRUEF_DATEI, alsCp1252(csv));
		}
	});

	it('erfüllt die Feldregeln des DATEV-Formats für jede Zeile', async () => {
		const db = await aufbau();
		const e = datevEinstellungen({ berater: '1001', mandant: '1', skr: '03' });
		const csv = buchungsstapel(
			{
				berater: '1001',
				mandant: '1',
				skr: '03',
				jahr: 2025,
				bezeichnung: 'Rechenschaft EÜR 2025',
				erzeugt: new Date()
			},
			datevBuchungen(db, 1, 2025, e).buchungen
		);
		expect(csv.endsWith('\r\n')).toBe(true);
		const [kopf, , ...zeilen] = csv.trimEnd().split('\r\n');
		const h = kopf.split(';');
		// Textfelder im Header in Anführungszeichen; Zahlen-/Datumsfelder im verlangten Format
		for (const i of [1, 4, 8, 9, 10, 17, 18, 22, 27, 31]) expect(h[i - 1]).toMatch(/^".*"$/);
		expect(h[10]).toMatch(/^\d{4,7}$/); // Beraternummer
		expect(h[11]).toMatch(/^\d{1,5}$/); // Mandantennummer
		for (const i of [13, 15, 16]) expect(h[i - 1]).toMatch(/^20\d{6}$/);
		expect(h[13]).toBe('4'); // Sachkontenlänge
		expect(['0', '1']).toContain(h[20]); // Festschreibung
		expect(zeilen).toHaveLength(4);
		for (const z of zeilen) {
			const f = z.split(';');
			expect(f).toHaveLength(125);
			expect(f[0]).toMatch(/^\d{1,10},\d{2}$/); // Umsatz positiv mit Komma
			expect(f[0]).not.toMatch(/^0+,00$/);
			expect(f[1]).toMatch(/^"[SH]"$/);
			for (const k of [f[6], f[7]]) expect(k).toMatch(/^\d{1,5}$/); // höchstens Sachkontenlänge + 1
			expect(f[6]).not.toBe(f[7]);
			expect(f[9]).toMatch(/^(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])$/); // TTMM
			expect(f[10]).toMatch(/^"[A-Za-z0-9$&%*+\-/]{0,36}"$/); // Belegfeld 1
			expect(f[13].length).toBeLessThanOrEqual(62); // Buchungstext max. 60 + Anführungszeichen
			expect(z).not.toMatch(/[\t\n]/);
		}
	});
});
