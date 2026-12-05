import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { importiereKunden, leseExcel } from './import';
import { analysiere, importiere } from './importRechnungen';
import { nummernkreise, rechnungen, zahlungen } from './db/schema';
import { parseInvoizKunden } from '#lib/domain/import/invoizKunden.js';

/** Minimal-PDF mit Textzeilen (zum Simulieren einer invoiz-Stornorechnung). */
function pdfMitText(zeilen: string[]) {
	const inhalt =
		'BT /F1 10 Tf 50 780 Td ' +
		zeilen.map((z, i) => `${i ? '0 -14 Td ' : ''}(${z}) Tj`).join(' ') +
		' ET';
	return Buffer.from(
		`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Length ${inhalt.length}>>stream\n${inhalt}\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF`,
		'latin1'
	);
}

const echt = [
	'.local/Rechnungsliste.xlsx',
	'.local/Kundenliste.xlsx',
	'.local/Rechnung_0088.pdf'
].every(existsSync);

describe.skipIf(!echt)('Import der echten invoiz-Daten (nur lokal)', () => {
	it('liest Tabelle + PDFs, ordnet Kunden und Stornos zu und importiert genau einmal', async () => {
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
		importiereKunden(
			db,
			1,
			parseInvoizKunden(await leseExcel(readFileSync('.local/Kundenliste.xlsx'))).zeilen.map(
				(z) => z.werte
			)
		);

		const basis = mkdtempSync(join(tmpdir(), 'rs-'));
		const ordner = join(basis, 'import-tmp', '00000000-0000-0000-0000-000000000000');
		mkdirSync(ordner, { recursive: true });
		copyFileSync('.local/Rechnungsliste.xlsx', join(ordner, 'Rechnungsliste.xlsx'));
		copyFileSync('.local/Rechnung_0088.pdf', join(ordner, 'Rechnung_0088.pdf'));
		writeFileSync(
			join(ordner, 'Stornorechnung_0081-S.pdf'),
			pdfMitText([
				'Firma Rechnungs-Nr. 0081-S',
				'Weg 1 Kunden-Nr. 10030',
				'Ort Rechnungsdatum 19.10.2026',
				'Stornorechnung',
				'zur Rechnungs-Nr. 0081',
				'Gesamt -540,00 EUR'
			])
		);
		writeFileSync(join(ordner, 'irgendwas.pdf'), pdfMitText(['Kein Rechnungstext']));

		const a = await analysiere(db, 1, ordner);
		expect(a.eintraege).toHaveLength(88);
		expect(a.eintraege.filter((e) => e.aktion === 'neu')).toHaveLength(88);
		const e88 = a.eintraege.find((e) => e.nummer === '0088')!;
		expect(e88).toMatchObject({ pdf: 'Rechnung_0088.pdf', kundennummer: '10027' });
		expect(e88.kunde?.nummer).toBe('10027');
		expect(a.eintraege.find((e) => e.nummer === '0081')!.stornoPdf).toMatchObject({
			nummer: '0081-S',
			datum: '2026-10-19'
		});
		expect(a.ungenutzt).toEqual([
			{ datei: 'irgendwas.pdf', grund: 'Keine Rechnungsnummer erkannt' }
		]);
		// Ohne PDF zugeordnet über den Namen: die meisten Kunden werden gefunden
		expect(a.eintraege.filter((e) => e.kunde).length).toBeGreaterThan(80);

		const r = await importiere(db, 1, basis, ordner, null);
		expect(r).toMatchObject({ rechnungen: 88, stornos: 1, pdfs: 2 });
		const alle = db.select().from(rechnungen).all();
		expect(
			alle
				.filter((x) => x.typ === 'rechnung' && x.status !== 'storniert')
				.reduce((s, x) => s + x.summeBruttoCent, 0)
		).toBe(2535627);
		expect(alle.find((x) => x.nummer === '0081-S')).toMatchObject({
			typ: 'storno',
			summeBruttoCent: -54000
		});
		expect(
			db.select().from(nummernkreise).where(eq(nummernkreise.dokumenttyp, 'rechnung')).get()!
				.naechsteNr
		).toBe(89);
		expect(db.select().from(zahlungen).all().length).toBe(84);
		expect(existsSync(ordner)).toBe(false);
	});
});
