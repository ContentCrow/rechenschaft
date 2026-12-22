import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { ausgaben, nutzer, positionen, rechnungen, zahlungen } from './db/schema';
import { schreibeCsv } from './csv';
import { erzeugeZip } from './zip';
import { leseZip } from './zipLesen';
import { analysiereTeilImport, importiereTeil, importVorlage } from './teilimport';
import { belegeZu } from './belege';
import { TEILIMPORT } from './teilimportSchema';

const PDF = Buffer.from('%PDF-1.4\nx\n%%EOF');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9]);
const csv = (name: string, zeilen: Record<string, string>[]) => {
	const kopf = TEILIMPORT.find((t) => t.name === name)!.spalten.map((s) => s.name);
	return Buffer.from(
		schreibeCsv(
			kopf,
			zeilen.map((z) => kopf.map((k) => z[k] ?? ''))
		),
		'utf8'
	);
};

async function instanz() {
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
	return {
		db,
		basis: mkdtempSync(join(tmpdir(), 'rs-teil-')),
		nutzerId: db.select().from(nutzer).get()!.id
	};
}

describe('Importvorlage', () => {
	it('enthält Anleitung, leere Tabellen und Beispiele', () => {
		const namen = leseZip(importVorlage()).map((d) => d.name);
		expect(namen).toContain('ANLEITUNG.md');
		expect(namen).toContain('ausgaben.csv');
		expect(namen).toContain('beispiele/rechnungen.csv');
	});
});

describe('Teilimport', () => {
	const paket = (extra: { name: string; inhalt: Buffer }[] = []) =>
		erzeugeZip([
			// mit Oberordner, wie beim Packen eines Ordners
			{
				name: 'Altdaten/kunden.csv',
				inhalt: csv('kunden', [
					{ nummer: '20001', typ: 'firma', firmenname: 'Muster GmbH', plz: '44787', ort: 'Bochum' }
				])
			},
			{
				name: 'Altdaten/rechnungen.csv',
				inhalt: csv('rechnungen', [
					{
						nummer: '2024-001',
						kundennummer: '20001',
						rechnungsdatum: '15.01.2024',
						betrag_brutto: '160,00'
					},
					{
						nummer: '2024-002',
						kundennummer: '20001',
						rechnungsdatum: '01.02.2024',
						betrag_brutto: '50',
						status: 'bezahlt'
					},
					{
						nummer: '2024-002-S',
						typ: 'storno',
						storno_zu: '2024-002',
						kundennummer: '20001',
						rechnungsdatum: '05.02.2024',
						betrag_brutto: '-50'
					}
				])
			},
			{
				name: 'Altdaten/positionen.csv',
				inhalt: csv('positionen', [
					{
						rechnungsnummer: '2024-001',
						bezeichnung: 'Beratung',
						menge: '2',
						einzelpreis_netto: '80'
					}
				])
			},
			{
				name: 'Altdaten/zahlungen.csv',
				inhalt: csv('zahlungen', [
					{ rechnungsnummer: '2024-001', datum: '22.01.2024', betrag: '160,00' }
				])
			},
			{
				name: 'Altdaten/ausgaben.csv',
				inhalt: csv('ausgaben', [
					{
						nummer: '001',
						empfaenger: 'Netcup GmbH',
						belegdatum: '2024-09-20',
						zahlungsdatum: '24.09.2024',
						betrag_brutto: '36.27',
						steuersatz: '19'
					},
					{
						empfaenger: 'Bäckerei',
						belegdatum: '01.10.2024',
						betrag_brutto: '4,20',
						belege: 'fotos/image.jpg'
					}
				])
			},
			{
				name: 'Altdaten/anlagen.csv',
				inhalt: csv('anlagen', [
					{
						bezeichnung: 'Notebook',
						anschaffungsdatum: '15.10.2024',
						betrag_brutto: '1190',
						steuersatz: '19',
						methode: 'digital',
						belege: 'belege/anlagen/notebook.pdf'
					}
				])
			},
			{
				name: 'Altdaten/finanzierungen.csv',
				inhalt: csv('finanzierungen', [{ datum: '03.02.2025', art: 'entnahme', betrag: '2000' }])
			},
			{ name: 'Altdaten/rechnungen/2024-001_Muster GmbH.pdf', inhalt: PDF },
			{
				name: 'Altdaten/rechnungen/2024-001_Muster GmbH.xml',
				inhalt: Buffer.from(
					'<?xml version="1.0"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"><ID>2024-001</ID></Invoice>'
				)
			},
			{ name: 'Altdaten/belege/ausgaben/001_netcup.pdf', inhalt: PDF },
			{ name: 'Altdaten/belege/ausgaben/1_seite2.jpg', inhalt: JPG },
			{ name: 'Altdaten/fotos/image.jpg', inhalt: JPG },
			{ name: 'Altdaten/belege/anlagen/notebook.pdf', inhalt: Buffer.from('%PDF-1.4\nnb\n%%EOF') },
			{
				name: 'Altdaten/beispiele/kunden.csv',
				inhalt: csv('kunden', [{ nummer: '99999', typ: 'firma', firmenname: 'Nur Beispiel' }])
			},
			...extra
		]);

	it('importiert alles, ordnet Belege zu und überspringt beim zweiten Lauf', async () => {
		const { db, basis, nutzerId } = await instanz();
		const pfad = join(basis, 'teil.zip');
		writeFileSync(pfad, paket());
		const a = analysiereTeilImport(db, 1, pfad);
		expect(a.allgemein).toEqual([]);
		expect(
			a.tabellen.flatMap((t) =>
				t.eintraege
					.filter((e) => e.fehler.length)
					.map((e) => `${t.name} ${e.zeile}: ${e.fehler.join(', ')}`)
			)
		).toEqual([]);
		expect(a.ok).toBe(true);
		expect(a.ungenutzt).toEqual([]);
		const r = importiereTeil(db, 1, basis, pfad, nutzerId);
		expect(r).toMatchObject({
			kunden: 1,
			rechnungen: 3,
			positionen: 1,
			zahlungen: 1,
			ausgaben: 2,
			anlagen: 1,
			finanzierungen: 1
		});

		const re = db.select().from(rechnungen).all();
		expect(re.find((x) => x.nummer === '2024-001')).toMatchObject({
			status: 'bezahlt',
			quelle: 'import',
			summeBruttoCent: 16000
		});
		expect(re.find((x) => x.nummer === '2024-001')!.originalPdfDateiId).not.toBeNull();
		// E-Rechnung (XML) wird als solche archiviert, nicht als Original-PDF
		expect(re.find((x) => x.nummer === '2024-001')).toMatchObject({ eRechnung: true });
		expect(re.find((x) => x.nummer === '2024-001')!.xmlDateiId).not.toBeNull();
		expect(re.find((x) => x.nummer === '2024-002')!.status).toBe('storniert');
		expect(re.find((x) => x.nummer === '2024-002-S')!.stornoZuId).toBe(
			re.find((x) => x.nummer === '2024-002')!.id
		);
		expect(db.select().from(positionen).get()).toMatchObject({ gesamtNettoCent: 16000 });
		// „bezahlt“ ohne Zahlungszeile → vorläufige Zahlung
		const z2 = db
			.select()
			.from(zahlungen)
			.where(eq(zahlungen.rechnungId, re.find((x) => x.nummer === '2024-002')!.id))
			.all();
		expect(z2).toHaveLength(1);

		const ag = db.select().from(ausgaben).all();
		expect(ag.map((x) => x.nummer)).toEqual(['001', '002']);
		expect(belegeZu(db, 1, 'ausgabe', ag[0].id).map((b) => b.originalName)).toEqual([
			'001_netcup.pdf',
			'1_seite2.jpg'
		]);
		expect(belegeZu(db, 1, 'ausgabe', ag[1].id).map((b) => b.originalName)).toEqual([
			'002_Bäckerei_2024-10-01.jpg'
		]);

		const b = analysiereTeilImport(db, 1, pfad);
		expect(b.tabellen.flatMap((t) => t.eintraege).every((e) => e.aktion === 'vorhanden')).toBe(
			true
		);
	});

	it('meldet Fehler und importiert dann nichts', async () => {
		const { db, basis, nutzerId } = await instanz();
		const pfad = join(basis, 'kaputt.zip');
		writeFileSync(
			pfad,
			erzeugeZip([
				{
					name: 'rechnungen.csv',
					inhalt: csv('rechnungen', [
						{
							nummer: 'R1',
							kundennummer: '77777',
							rechnungsdatum: '31.02.2024',
							betrag_brutto: 'zehn'
						}
					])
				},
				{
					name: 'ausgaben.csv',
					inhalt: csv('ausgaben', [
						{ empfaenger: 'X', belegdatum: '01.01.2024', betrag_brutto: '5', belege: 'fehlt.pdf' }
					])
				}
			])
		);
		const a = analysiereTeilImport(db, 1, pfad);
		expect(a.ok).toBe(false);
		const fehler = a.tabellen.flatMap((t) => t.eintraege.flatMap((e) => e.fehler)).join(' | ');
		expect(fehler).toMatch(/Kunde 77777 nicht gefunden/);
		expect(fehler).toMatch(/Datum/);
		expect(fehler).toMatch(/fehlt\.pdf/);
		expect(() => importiereTeil(db, 1, basis, pfad, nutzerId)).toThrow(/Fehler/);
		expect(db.select().from(rechnungen).all()).toHaveLength(0);
	});

	it('doppelte Artikelnummern sind ein Fehler; 0-€-Rechnungen gelten ohne Zahlung als bezahlt', async () => {
		const { db, basis, nutzerId } = await instanz();
		const packe = (name: string, artikelNummern: string[]) => {
			const pfad = join(basis, name);
			writeFileSync(
				pfad,
				erzeugeZip([
					{
						name: 'artikel.csv',
						inhalt: csv(
							'artikel',
							artikelNummern.map((nummer) => ({
								nummer,
								bezeichnung: 'Beratung',
								preis_netto: '80'
							}))
						)
					},
					{
						name: 'kunden.csv',
						inhalt: csv('kunden', [{ nummer: '20001', typ: 'firma', firmenname: 'Muster GmbH' }])
					},
					{
						name: 'rechnungen.csv',
						inhalt: csv('rechnungen', [
							{
								nummer: 'N-1',
								kundennummer: '20001',
								rechnungsdatum: '15.01.2024',
								betrag_brutto: '0'
							}
						])
					}
				])
			);
			return pfad;
		};
		const doppelt = analysiereTeilImport(db, 1, packe('doppelt.zip', ['A1', 'A1']));
		expect(doppelt.ok).toBe(false);
		expect(doppelt.tabellen.flatMap((t) => t.eintraege.flatMap((e) => e.fehler)).join(' ')).toMatch(
			/Artikelnummer doppelt/
		);

		importiereTeil(db, 1, basis, packe('gut.zip', ['A1', 'A2']), nutzerId);
		expect(db.select().from(rechnungen).get()!.status).toBe('bezahlt');
		expect(db.select().from(zahlungen).all()).toEqual([]);
	});
});
