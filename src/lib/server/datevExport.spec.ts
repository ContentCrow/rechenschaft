import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import {
	anlagen,
	ausgaben,
	dateien,
	finanzierungen,
	firmen,
	kunden,
	positionen,
	rechnungen,
	steuerstatus,
	zahlungen
} from './db/schema';
import { speichereDatei } from './dateien';
import { leseZip } from './zipLesen';
import {
	datevBuchungen,
	speichereDatevEinstellungen,
	datevExport,
	datevPruefblatt
} from './datevExport';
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

/** Regelbesteuerte Firma mit Beleg-Ablage für die Fälle rund um Jahreswechsel und Steuersätze */
async function regelbesteuert() {
	const db = await aufbau();
	const basis = mkdtempSync(join(tmpdir(), 'rs-dv-'));
	for (const t of [zahlungen, rechnungen, ausgaben, finanzierungen]) db.delete(t).run();
	db.update(steuerstatus).set({ art: 'regelbesteuert', versteuerung: 'ist' }).run();
	db.update(firmen)
		.set({ datev: { berater: '1001', mandant: '1', skr: '03' } })
		.run();
	const kundeId = db.select().from(kunden).get()!.id;
	const pdf = (typ: 'rechnung' | 'anlage', id: number) =>
		speichereDatei(db, basis, {
			firmaId: 1,
			besitzerTyp: typ,
			besitzerId: id,
			art: typ === 'rechnung' ? 'rechnung_pdf' : 'beleg',
			inhalt: Buffer.from(`%PDF-1.4 ${typ} ${id}`),
			name: 'x.pdf',
			mime: 'application/pdf'
		});
	const rechnung = (
		nummer: string,
		datum: string,
		teile: [satz: number, netto: number][],
		gezahlt: [datum: string, cent: number][]
	) => {
		const netto = teile.reduce((s, [, n]) => s + n, 0);
		const steuer = teile.reduce((s, [satz, n]) => s + Math.round((n * satz) / 10000), 0);
		const r = db
			.insert(rechnungen)
			.values({
				firmaId: 1,
				kundeId,
				nummer,
				status: 'bezahlt',
				rechnungsdatum: datum,
				summeNettoCent: netto,
				summeSteuerCent: steuer,
				summeBruttoCent: netto + steuer
			})
			.returning()
			.get();
		teile.forEach(([satz, n], i) =>
			db
				.insert(positionen)
				.values({
					rechnungId: r.id,
					pos: i + 1,
					bezeichnung: 'Leistung',
					einzelpreisCent: n,
					steuersatzHundertstel: satz,
					gesamtNettoCent: n
				})
				.run()
		);
		for (const [d, cent] of gezahlt)
			db.insert(zahlungen).values({ rechnungId: r.id, datum: d, betragCent: cent }).run();
		db.update(rechnungen)
			.set({ pdfDateiId: pdf('rechnung', r.id).id })
			.where(eq(rechnungen.id, r.id))
			.run();
		return r.id;
	};
	const anlage = (angeschafft: string, bezahlt: string | null) => {
		const x = db
			.insert(anlagen)
			.values({
				firmaId: 1,
				bezeichnung: 'Kamera',
				anschaffungsdatum: angeschafft,
				zahlungsdatum: bezahlt,
				betragBruttoCent: 119000,
				betragNettoCent: 100000,
				anschaffungskostenCent: 100000,
				vorsteuerAbziehbar: true,
				methode: 'linear'
			})
			.returning()
			.get();
		pdf('anlage', x.id);
		return x.id;
	};
	const dateien = (jahr: number) =>
		leseZip(datevExport(db, basis, 1, jahr).zip).map((d) => ({
			name: d.name.replace(`Belege_${jahr}/`, ''),
			text: d.inhalt().toString('utf8')
		}));
	const stapel = (jahr: number) =>
		datevBuchungen(db, 1, jahr, datevEinstellungen({ berater: '1001', mandant: '1', skr: '03' }));
	return { db, basis, rechnung, anlage, dateien, stapel };
}

describe('DATEV-Export: Belege und Buchungen passen zusammen', () => {
	it('Rechnung vom Dezember, bezahlt im Januar: PDF liegt in beiden Jahren, gebucht nur bei Zahlung', async () => {
		const f = await regelbesteuert();
		f.rechnung('0100', '2025-12-15', [[1900, 10000]], [['2026-01-10', 11900]]);
		expect(f.stapel(2025).buchungen).toEqual([]);
		expect(f.stapel(2026).buchungen.map((b) => [b.beleg, b.cent])).toEqual([['0100', 11900]]);
		for (const jahr of [2025, 2026]) {
			const d = f.dateien(jahr);
			expect(d.map((x) => x.name)).toContain('Rechnungen/0100_Kunde GmbH.pdf');
			expect(datevPruefblatt(f.db, f.basis, 1, jahr).fehlend).toEqual([]);
		}
		expect(f.dateien(2026).find((x) => x.name === 'Verzeichnis.csv')!.text).toContain(
			'Rechnung aus 2025, Zahlung 2026'
		);
	});

	it('Anlage über den Jahreswechsel: gleiche Nummer in Stapel, Verzeichnis und Dateiname', async () => {
		const f = await regelbesteuert();
		const id = f.anlage('2025-12-20', '2026-01-05');
		const b = f.stapel(2026).buchungen;
		expect(b.map((x) => [x.beleg, x.bu])).toEqual([[`AN${id}`, '9']]);
		const d = f.dateien(2026);
		expect(d.map((x) => x.name)).toContain(`Anlagen/AN${id}_2025-12-20_Kamera.pdf`);
		expect(d.find((x) => x.name === 'Verzeichnis.csv')!.text).toContain(`;AN${id};`);
		expect(f.dateien(2025).map((x) => x.name)).toContain(`Anlagen/AN${id}_2025-12-20_Kamera.pdf`);
	});

	it('7 %, gemischte Sätze und Teilzahlungen: centgenau auf die Erlöskonten', async () => {
		const f = await regelbesteuert();
		f.rechnung('0101', '2026-02-01', [[700, 10000]], [['2026-02-05', 10700]]);
		// 119,00 € zu 19 % und 53,50 € zu 7 %, in zwei krummen Teilen bezahlt
		const teile: [number, number][] = [
			[1900, 10000],
			[700, 5000]
		];
		f.rechnung('0102', '2026-03-01', teile, [
			['2026-03-05', 3333],
			['2026-03-06', 13917]
		]);
		const { buchungen, hinweise } = f.stapel(2026);
		const summe = (konto: string, beleg: string) =>
			buchungen
				.filter((b) => b.gegenkonto === konto && b.beleg === beleg)
				.reduce((s, b) => s + b.cent, 0);
		expect(summe('8300', '0101')).toBe(10700);
		expect(summe('8400', '0101')).toBe(0);
		const je = (datum: string) => buchungen.filter((b) => b.datum === datum).map((b) => b.cent);
		expect(je('2026-03-05').reduce((s, c) => s + c)).toBe(3333);
		expect(je('2026-03-06').reduce((s, c) => s + c)).toBe(13917);
		expect(Math.abs(summe('8400', '0102') - 11900)).toBeLessThanOrEqual(1);
		expect(Math.abs(summe('8300', '0102') - 5350)).toBeLessThanOrEqual(1);
		expect(hinweise.join(' ')).toMatch(/mehreren Steuersätzen.*0102/);
	});

	it('steuerfreie Erlöse laufen nicht über ein Automatikkonto und werden genannt', async () => {
		const f = await regelbesteuert();
		f.rechnung('0103', '2026-04-01', [[0, 10000]], [['2026-04-02', 10000]]);
		const { buchungen, hinweise } = f.stapel(2026);
		expect(buchungen.map((b) => b.gegenkonto)).toEqual(['8200']);
		expect(hinweise.join(' ')).toContain('0103 (0 %)');
	});

	it('Prüfblatt nennt fehlende PDFs und Dateien; der Export bricht nicht ab', async () => {
		const f = await regelbesteuert();
		const ohne = f.rechnung('0104', '2026-05-01', [[1900, 10000]], [['2026-05-02', 11900]]);
		const weg = f.rechnung('0105', '2026-05-01', [[1900, 10000]], [['2026-05-02', 11900]]);
		f.db.update(rechnungen).set({ pdfDateiId: null }).where(eq(rechnungen.id, ohne)).run();
		const datei = f.db.select().from(rechnungen).where(eq(rechnungen.id, weg)).get()!.pdfDateiId!;
		const pfad = f.db.select().from(dateien).where(eq(dateien.id, datei)).get()!.pfad;
		rmSync(join(f.basis, pfad), { force: true });
		const p = datevPruefblatt(f.db, f.basis, 1, 2026);
		expect(p.fehlend.map((x) => [x.nr, x.grund, x.erzeugbar, x.gebucht])).toEqual([
			['0104', 'PDF noch nicht erzeugt', true, true],
			['0105', 'Datei fehlt in der Ablage', false, true]
		]);
		expect([p.buchungen, p.vorgaenge]).toEqual([2, 2]);
		expect(datevExport(f.db, f.basis, 1, 2026).fehlend).toBe(2);
	});
});
