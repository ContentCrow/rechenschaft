import { randomBytes } from 'node:crypto';
import { PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';

// PDF/A-3b-Kennzeichnung für E-Rechnungs-PDFs (ZUGFeRD/Factur-X verlangt PDF/A-3):
// - OutputIntent mit sRGB-Farbprofil (geräteunabhängige Farben)
// - XMP-Metadaten mit pdfaid (Teil 3, Stufe B), synchron zum Info-Verzeichnis
// - Factur-X-Angaben samt PDF/A-Erweiterungsschema (eigene XMP-Eigenschaften müssen deklariert sein)
// - Dokument-ID im Trailer
// Ob das Ergebnis tatsächlich konform ist, entscheidet ein Prüfprogramm (veraPDF, z. B. in Mustang).

// ------------------------------------------------------------------ sRGB-ICC-Profil (v2)

const s15f16 = (v: number) => {
	const b = Buffer.alloc(4);
	b.writeInt32BE(Math.round(v * 65536));
	return b;
};
const sig = (s: string) => Buffer.from(s, 'latin1');
const u32 = (v: number) => {
	const b = Buffer.alloc(4);
	b.writeUInt32BE(v);
	return b;
};
const auf4 = (b: Buffer) =>
	b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b;

function xyzTag(x: number, y: number, z: number) {
	return Buffer.concat([sig('XYZ '), Buffer.alloc(4), s15f16(x), s15f16(y), s15f16(z)]);
}

function descTag(text: string) {
	const ascii = Buffer.from(`${text}\0`, 'latin1');
	return Buffer.concat([
		sig('desc'),
		Buffer.alloc(4),
		u32(ascii.length),
		ascii,
		u32(0), // Unicode-Sprachcode
		u32(0), // Unicode-Länge
		Buffer.alloc(2 + 1 + 67) // ScriptCode (leer)
	]);
}

function textTag(text: string) {
	return Buffer.concat([sig('text'), Buffer.alloc(4), Buffer.from(`${text}\0`, 'latin1')]);
}

/** sRGB-Tonwertkurve (IEC 61966-2.1) als Stützstellen. */
function curvTag(punkte = 1024) {
	const werte = Buffer.alloc(punkte * 2);
	for (let i = 0; i < punkte; i++) {
		const v = i / (punkte - 1);
		const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
		werte.writeUInt16BE(Math.round(linear * 65535), i * 2);
	}
	return Buffer.concat([sig('curv'), Buffer.alloc(4), u32(punkte), werte]);
}

let icc: Buffer | null = null;

/** Monitor-Profil sRGB (ICC v2.1), Primärvalenzen nach Bradford auf D50 adaptiert. */
export function srgbProfil(): Buffer {
	if (icc) return icc;
	const kurve = auf4(curvTag());
	const tags: [string, Buffer][] = [
		['desc', auf4(descTag('sRGB IEC61966-2.1'))],
		['cprt', auf4(textTag('Kein Copyright, frei verwendbar (Rechenschaft)'))],
		['wtpt', xyzTag(0.9642, 1.0, 0.8249)],
		['rXYZ', xyzTag(0.4360747, 0.2225045, 0.0139322)],
		['gXYZ', xyzTag(0.3850649, 0.7168786, 0.0971045)],
		['bXYZ', xyzTag(0.1430804, 0.0606169, 0.7141733)],
		['rTRC', kurve],
		['gTRC', kurve],
		['bTRC', kurve]
	];
	const tabelleLaenge = 4 + tags.length * 12;
	let offset = 128 + tabelleLaenge;
	const daten: Buffer[] = [];
	const eintraege: Buffer[] = [];
	const schonAbgelegt = new Map<Buffer, number>();
	for (const [name, inhalt] of tags) {
		let pos = schonAbgelegt.get(inhalt);
		if (pos === undefined) {
			pos = offset;
			schonAbgelegt.set(inhalt, pos);
			daten.push(inhalt);
			offset += inhalt.length;
		}
		// Größe ohne Auffüllbytes angeben
		const groesse = name.endsWith('TRC') ? curvTag().length : inhalt.length;
		eintraege.push(Buffer.concat([sig(name), u32(pos), u32(groesse)]));
	}
	const gesamt = offset;
	const kopf = Buffer.alloc(128);
	kopf.writeUInt32BE(gesamt, 0);
	kopf.writeUInt32BE(0x02100000, 8); // Version 2.1
	sig('mntr').copy(kopf, 12);
	sig('RGB ').copy(kopf, 16);
	sig('XYZ ').copy(kopf, 20);
	[2026, 1, 1, 0, 0, 0].forEach((v, i) => kopf.writeUInt16BE(v, 24 + i * 2));
	sig('acsp').copy(kopf, 36);
	kopf.writeUInt32BE(0, 64); // Wiedergabeabsicht: perzeptiv
	s15f16(0.9642).copy(kopf, 68);
	s15f16(1.0).copy(kopf, 72);
	s15f16(0.8249).copy(kopf, 76);
	icc = Buffer.concat([kopf, u32(tags.length), ...eintraege, ...daten]);
	return icc;
}

// ------------------------------------------------------------------ XMP

const xml = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xmpDatum = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

export interface FacturX {
	/** Name des eingebetteten XML, z. B. xrechnung.xml */
	dateiname: string;
	/** MINIMUM, BASIC WL, BASIC, EN 16931, EXTENDED oder XRECHNUNG */
	stufe: string;
}

const FX_EIGENSCHAFTEN: [string, string][] = [
	['DocumentFileName', 'Name der eingebetteten XML-Rechnung'],
	['DocumentType', 'INVOICE'],
	['Version', 'Version des Factur-X-XML-Schemas'],
	['ConformanceLevel', 'Profil der Factur-X-Rechnung']
];

function xmpPaket(m: {
	titel: string;
	autor: string;
	betreff: string;
	werkzeug: string;
	producer: string;
	erstellt: Date;
	geaendert: Date;
	facturX?: FacturX;
}) {
	const fx = m.facturX;
	const beschreibung = (inhalt: string, ns: string) =>
		`  <rdf:Description rdf:about="" ${ns}>\n${inhalt}\n  </rdf:Description>`;
	const teile = [
		beschreibung(
			'   <pdfaid:part>3</pdfaid:part>\n   <pdfaid:conformance>B</pdfaid:conformance>',
			'xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"'
		),
		beschreibung(
			[
				`   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(m.titel)}</rdf:li></rdf:Alt></dc:title>`,
				m.autor
					? `   <dc:creator><rdf:Seq><rdf:li>${xml(m.autor)}</rdf:li></rdf:Seq></dc:creator>`
					: '',
				m.betreff
					? `   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xml(m.betreff)}</rdf:li></rdf:Alt></dc:description>`
					: '',
				'   <dc:format>application/pdf</dc:format>'
			]
				.filter(Boolean)
				.join('\n'),
			'xmlns:dc="http://purl.org/dc/elements/1.1/"'
		),
		beschreibung(
			[
				`   <xmp:CreatorTool>${xml(m.werkzeug)}</xmp:CreatorTool>`,
				`   <xmp:CreateDate>${xmpDatum(m.erstellt)}</xmp:CreateDate>`,
				`   <xmp:ModifyDate>${xmpDatum(m.geaendert)}</xmp:ModifyDate>`,
				`   <xmp:MetadataDate>${xmpDatum(m.geaendert)}</xmp:MetadataDate>`
			].join('\n'),
			'xmlns:xmp="http://ns.adobe.com/xap/1.0/"'
		),
		beschreibung(
			`   <pdf:Producer>${xml(m.producer)}</pdf:Producer>`,
			'xmlns:pdf="http://ns.adobe.com/pdf/1.3/"'
		)
	];
	if (fx) {
		teile.push(
			beschreibung(
				[
					'   <fx:DocumentType>INVOICE</fx:DocumentType>',
					`   <fx:DocumentFileName>${xml(fx.dateiname)}</fx:DocumentFileName>`,
					'   <fx:Version>1.0</fx:Version>',
					`   <fx:ConformanceLevel>${xml(fx.stufe)}</fx:ConformanceLevel>`
				].join('\n'),
				'xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"'
			),
			// Eigene XMP-Eigenschaften müssen in PDF/A über ein Erweiterungsschema deklariert sein
			beschreibung(
				[
					'   <pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource">',
					'    <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>',
					'    <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>',
					'    <pdfaSchema:prefix>fx</pdfaSchema:prefix>',
					'    <pdfaSchema:property><rdf:Seq>',
					...FX_EIGENSCHAFTEN.map(
						([name, text]) =>
							`     <rdf:li rdf:parseType="Resource"><pdfaProperty:name>${name}</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>${text}</pdfaProperty:description></rdf:li>`
					),
					'    </rdf:Seq></pdfaSchema:property>',
					'   </rdf:li></rdf:Bag></pdfaExtension:schemas>'
				].join('\n'),
				'xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#"'
			)
		);
	}
	const bom = String.fromCharCode(0xfeff);
	return (
		`<?xpacket begin="${bom}" id="W5M0MpCehiHzreSzNTczkc9d"?>\n` +
		'<x:xmpmeta xmlns:x="adobe:ns:meta/">\n' +
		' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n' +
		teile.join('\n') +
		'\n </rdf:RDF>\n</x:xmpmeta>\n' +
		// Platz für spätere Änderungen, wie in XMP üblich
		`${' '.repeat(100)}\n`.repeat(20) +
		'<?xpacket end="w"?>'
	);
}

/**
 * Kennzeichnet ein (bereits geladenes) PDF als PDF/A-3b: Farbprofil, XMP-Metadaten passend zum
 * Info-Verzeichnis, Dokument-ID. Optional mit Factur-X-Angaben für ein eingebettetes XML.
 */
export function machePdfA3(doc: PDFDocument, facturX?: FacturX) {
	const ctx = doc.context;
	const katalog = doc.catalog;

	// 1) OutputIntent mit sRGB-Profil
	const profil = ctx.register(ctx.flateStream(srgbProfil(), { N: 3 }));
	const absicht = ctx.register(
		ctx.obj({
			Type: 'OutputIntent',
			S: 'GTS_PDFA1',
			OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'),
			Info: PDFString.of('sRGB IEC61966-2.1'),
			RegistryName: PDFString.of('http://www.color.org'),
			DestOutputProfile: profil
		})
	);
	katalog.set(PDFName.of('OutputIntents'), ctx.obj([absicht]));

	// 2) Info-Verzeichnis und XMP mit denselben Werten
	const jetzt = new Date(Math.floor(Date.now() / 1000) * 1000);
	const erstellt = new Date(Math.floor((doc.getCreationDate() ?? jetzt).getTime() / 1000) * 1000);
	doc.setCreationDate(erstellt);
	doc.setModificationDate(jetzt);
	const titel = doc.getTitle() ?? '';
	const werkzeug = doc.getCreator() ?? 'Rechenschaft';
	const producer = doc.getProducer() ?? 'Rechenschaft';
	doc.setCreator(werkzeug);
	doc.setProducer(producer);
	const xmp = xmpPaket({
		titel,
		autor: doc.getAuthor() ?? '',
		betreff: doc.getSubject() ?? '',
		werkzeug,
		producer,
		erstellt,
		geaendert: jetzt,
		facturX
	});
	// Metadaten-Strom unkomprimiert (PDF/A erlaubt hier keinen Filter)
	katalog.set(
		PDFName.of('Metadata'),
		ctx.register(ctx.stream(xmp, { Type: 'Metadata', Subtype: 'XML' }))
	);

	// 3) Dokument-ID im Trailer
	if (!ctx.trailerInfo.ID) {
		const id = PDFHexString.of(randomBytes(16).toString('hex'));
		ctx.trailerInfo.ID = ctx.obj([id, id]);
	}
}
