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

/** Minimal-PDF mit den angegebenen Textbefehlen; F1 und F2 sind beide Helvetica */
const pdfMit = (befehle: string) =>
	Buffer.from(
		`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R/F2 6 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n6 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Length ${befehle.length}>>stream\n${befehle}\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF`
	);

it('liest ein selbst erzeugtes PDF', async () => {
	const pdf = pdfMit(
		'BT /F1 10 Tf 50 700 Td (Firma Rechnungs-Nr. 0042) Tj 0 -14 Td (Gesamt 12,50 EUR) Tj ET'
	);
	expect(await pdfZeilen(pdf)).toEqual(['Firma Rechnungs-Nr. 0042', 'Gesamt 12,50 EUR']);
});

it('setzt Wortstücke unterschnittener Schriften zusammen, Spalten bleiben getrennt', async () => {
	// Der Schriftwechsel sorgt dafür, dass pdf.js die Stücke einzeln liefert (wie unter macOS)
	const pdf = pdfMit(
		[
			'BT /F1 10 Tf',
			'1 0 0 1 50 700 Tm (Beispiel) Tj',
			// „Rechnungs-Nr.“ in drei Stücken, die Nummer mit Leerzeichen im selben Stück
			'1 0 0 1 300 700 Tm (Re) Tj /F2 10 Tf 1 0 0 1 312.3 700 Tm (chnungs) Tj /F1 10 Tf 1 0 0 1 349.9 700 Tm (-Nr. 0042) Tj',
			// Lücke von Spaltenbreite ohne Leerzeichen im PDF
			'1 0 0 1 50 686 Tm (Ge) Tj /F2 10 Tf 1 0 0 1 62.9 686 Tm (samt) Tj /F1 10 Tf 1 0 0 1 90 686 Tm (12,50) Tj',
			'ET'
		].join('\n')
	);
	expect(await pdfZeilen(pdf)).toEqual(['Beispiel Rechnungs-Nr. 0042', 'Gesamt 12,50']);
});
