import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { XMLValidator } from 'fast-xml-parser';
import { machePdfA3, srgbProfil } from './pdfa';

describe('sRGB-Profil', () => {
	it('hat einen gültigen ICC-Kopf und eine Tag-Tabelle innerhalb der Datei', () => {
		const p = srgbProfil();
		expect(p.readUInt32BE(0)).toBe(p.length);
		expect(p.subarray(36, 40).toString('latin1')).toBe('acsp');
		expect(p.subarray(12, 24).toString('latin1')).toBe('mntrRGB XYZ ');
		const anzahl = p.readUInt32BE(128);
		const namen: string[] = [];
		for (let i = 0; i < anzahl; i++) {
			const o = 132 + i * 12;
			namen.push(p.subarray(o, o + 4).toString('latin1'));
			const start = p.readUInt32BE(o + 4);
			const groesse = p.readUInt32BE(o + 8);
			expect(start % 4).toBe(0);
			expect(start + groesse).toBeLessThanOrEqual(p.length);
		}
		expect(namen.sort()).toEqual(
			['bTRC', 'bXYZ', 'cprt', 'desc', 'gTRC', 'gXYZ', 'rTRC', 'rXYZ', 'wtpt'].sort()
		);
	});
});

describe('PDF/A-3-Kennzeichnung', () => {
	it('OutputIntent, XMP passend zum Info-Verzeichnis, Factur-X-Schema, Dokument-ID', async () => {
		const doc = await PDFDocument.create({ updateMetadata: false });
		doc.addPage();
		doc.setTitle('Rechnung 0042 & Co');
		doc.setAuthor('Muster Design');
		doc.setCreator('Rechenschaft');
		doc.setProducer('Rechenschaft (Chromium, pdf-lib)');
		doc.setCreationDate(new Date('2026-10-31T10:00:00.123Z'));
		machePdfA3(doc, { dateiname: 'xrechnung.xml', stufe: 'XRECHNUNG' });
		const neu = await PDFDocument.load(await doc.save(), { updateMetadata: false });

		const absichten = neu.catalog.lookup(PDFName.of('OutputIntents'), PDFArray);
		const absicht = absichten.lookup(0, PDFDict);
		expect(absicht.get(PDFName.of('S'))?.toString()).toBe('/GTS_PDFA1');
		expect(absicht.lookup(PDFName.of('DestOutputProfile'))).toBeTruthy();

		const meta = neu.catalog.lookup(PDFName.of('Metadata')) as PDFRawStream;
		expect(meta.dict.get(PDFName.of('Filter'))).toBeUndefined();
		const xmp = Buffer.from(meta.contents).toString('utf8');
		const inhalt = xmp.replace(/^<\?xpacket[^>]*\?>/, '').replace(/<\?xpacket[^>]*\?>$/, '');
		expect(XMLValidator.validate(inhalt)).toBe(true);
		expect(xmp).toContain('<pdfaid:part>3</pdfaid:part>');
		expect(xmp).toContain('<pdfaid:conformance>B</pdfaid:conformance>');
		expect(xmp).toContain('Rechnung 0042 &amp; Co');
		expect(xmp).toContain('<pdfaSchema:prefix>fx</pdfaSchema:prefix>');
		expect(xmp).toContain('<fx:ConformanceLevel>XRECHNUNG</fx:ConformanceLevel>');
		// Datum im Info-Verzeichnis und im XMP gleich (sekundengenau)
		expect(neu.getCreationDate()?.toISOString()).toBe('2026-10-31T10:00:00.000Z');
		expect(xmp).toContain('<xmp:CreateDate>2026-10-31T10:00:00Z</xmp:CreateDate>');
		expect(xmp).toContain(
			`<xmp:ModifyDate>${neu.getModificationDate()!.toISOString().replace('.000Z', 'Z')}</xmp:ModifyDate>`
		);
		expect(xmp).toContain(`<pdf:Producer>${neu.getProducer()}</pdf:Producer>`);
		expect(neu.context.trailerInfo.ID).toBeTruthy();
	});
});
