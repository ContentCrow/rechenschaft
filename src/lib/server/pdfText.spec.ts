import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { pdfZeilen } from './pdfText';
import { parseInvoizPdfText } from '#lib/domain/import/invoizRechnungen.js';

// Echte invoiz-PDFs liegen nur lokal in .local/ (nicht im Repository) – Test wird sonst übersprungen.
const datei = '.local/Rechnung_0088.pdf';
it.skipIf(!existsSync(datei))('liest eine echte invoiz-Rechnung', async () => {
	const d = parseInvoizPdfText(await pdfZeilen(readFileSync(datei)));
	expect(d).toMatchObject({
		nummer: '0088',
		kundennummer: '10027',
		rechnungsdatum: '2026-10-31',
		storno: false,
		bruttoCent: 200000
	});
});

it('liest ein selbst erzeugtes PDF', async () => {
	// Minimal-PDF mit zwei Textzeilen
	const pdf = Buffer.from(
		'%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Length 88>>stream\nBT /F1 10 Tf 50 700 Td (Firma Rechnungs-Nr. 0042) Tj 0 -14 Td (Gesamt 12,50 EUR) Tj ET\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF'
	);
	expect(await pdfZeilen(pdf)).toEqual(['Firma Rechnungs-Nr. 0042', 'Gesamt 12,50 EUR']);
});
