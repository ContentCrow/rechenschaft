import { and, eq, isNull } from 'drizzle-orm';
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFString,
	type PDFRef
} from 'pdf-lib';
import type { DB } from './db/oeffnen';
import { firmen, rechnungen } from './db/schema';
import { leseDatei, speichereDatei } from './dateien';
import { dokumentEingabe, holeRechnung } from './rechnungen';
import { protokolliere } from './aktivitaeten';
import { machePdfA3 } from './pdfa';
import { aktiveModule } from '#lib/domain/module.js';
import {
	erzeugeXRechnung,
	pruefeERechnung,
	type ERechnungEingabe,
	type KundeVoll
} from '#lib/domain/xrechnung.js';

type Rechnung = NonNullable<ReturnType<typeof holeRechnung>>;
type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];

/** Ist das Ausstellen von E-Rechnungen für die Firma eingeschaltet (Einstellungen → Funktionen)? */
export function eRechnungAusstellbar(db: DB, firmaId: number): boolean {
	const f = db
		.select({ m: firmen.deaktivierteModule })
		.from(firmen)
		.where(eq(firmen.id, firmaId))
		.get();
	return aktiveModule(f?.m ?? []).erechnung;
}

function eingabe(db: DB, r: Rechnung): ERechnungEingabe {
	const d = dokumentEingabe(db, r);
	return { ...d, kunde: d.kunde as KundeVoll | null };
}

/** Zusätzliche Pflichtangaben für die E-Rechnung prüfen (nur wenn gewählt und eingeschaltet). */
export function pruefeERechnungZu(db: DB, r: Rechnung) {
	if (!r.eRechnung || !eRechnungAusstellbar(db, r.firmaId)) return { fehler: [], warnungen: [] };
	return pruefeERechnung(eingabe(db, r));
}

/**
 * XRechnung einer abgeschlossenen Rechnung: beim ersten Aufruf aus den eingefrorenen Daten erzeugt
 * und archiviert, danach immer exakt diese Datei. null, wenn keine E-Rechnung gewählt ist oder
 * das Ausstellen (bei noch nicht erzeugten) abgeschaltet wurde.
 */
export function sichereXRechnung(
	db: DB,
	basis: string,
	r: Rechnung,
	nutzerId: number | null
): { dateiId: number; inhalt: Buffer } | null {
	if (r.xmlDateiId) {
		const d = leseDatei(db, basis, r.xmlDateiId);
		if (!d.unveraendert)
			throw new Error('Das archivierte XML wurde verändert (Prüfsumme stimmt nicht).');
		return { dateiId: r.xmlDateiId, inhalt: d.inhalt };
	}
	return db.transaction((tx) => archiviereXRechnung(db, tx, basis, r, nutzerId));
}

/**
 * Erzeugt und archiviert die XRechnung innerhalb einer laufenden Transaktion – beim Abschluss
 * zusammen mit der Nummernvergabe, damit es keinen Zwischenstand „Nummer ohne E-Rechnung“ gibt.
 * Gelesen wird über `db` (dieselbe Verbindung, sieht also die Änderungen der Transaktion).
 */
export function archiviereXRechnung(
	db: DB,
	tx: Tx,
	basis: string,
	r: Rechnung,
	nutzerId: number | null
): { dateiId: number; inhalt: Buffer } | null {
	if (!r.eRechnung || !r.nummer || r.quelle === 'import') return null;
	if (!eRechnungAusstellbar(db, r.firmaId)) return null;
	const aktuell = tx
		.select({ x: rechnungen.xmlDateiId })
		.from(rechnungen)
		.where(eq(rechnungen.id, r.id))
		.get();
	if (aktuell?.x) return { dateiId: aktuell.x, inhalt: leseDatei(db, basis, aktuell.x).inhalt };
	const inhalt = Buffer.from(erzeugeXRechnung(eingabe(db, r)), 'utf8');
	const d = speichereDatei(tx, basis, {
		firmaId: r.firmaId,
		besitzerTyp: 'rechnung',
		besitzerId: r.id,
		art: 'erechnung_xml',
		inhalt,
		name: `XRechnung-${r.nummer}.xml`,
		mime: 'application/xml'
	});
	tx.update(rechnungen)
		.set({ xmlDateiId: d.id })
		.where(and(eq(rechnungen.id, r.id), isNull(rechnungen.xmlDateiId)))
		.run();
	protokolliere(tx, {
		firmaId: r.firmaId,
		bezugTyp: 'rechnung',
		bezugId: r.id,
		text: 'E-Rechnung (XRechnung) erzeugt und archiviert',
		nutzerId
	});
	return { dateiId: d.id, inhalt };
}

const pdfDatum = (d: Date) =>
	PDFString.of(`D:${d.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`);

/**
 * Bettet das XML als „xrechnung.xml“ ins PDF ein – so, wie ZUGFeRD/Factur-X es vorsieht
 * (Anhang mit AFRelationship /Alternative, /AF im Katalog, Factur-X-Angaben in den XMP-Metadaten).
 * Zusätzlich als PDF/A-3b gekennzeichnet (siehe pdfa.ts); Beispiel mit veraPDF (Mustang 2.26.0) geprüft.
 */
export async function bettePdfEin(pdf: Buffer, xml: Buffer): Promise<Buffer> {
	const doc = await PDFDocument.load(pdf, { updateMetadata: false });
	const ctx = doc.context;
	const jetzt = new Date();
	const name = 'xrechnung.xml';
	const strom = ctx.flateStream(xml, {
		Type: 'EmbeddedFile',
		Subtype: 'text/xml',
		Params: { Size: xml.length, ModDate: pdfDatum(jetzt), CreationDate: pdfDatum(jetzt) }
	});
	const stromRef = ctx.register(strom);
	const spez = ctx.obj({
		Type: 'Filespec',
		F: PDFString.of(name),
		UF: PDFHexString.fromText(name),
		Desc: PDFString.of('XRechnung (EN 16931)'),
		AFRelationship: 'Alternative',
		EF: { F: stromRef, UF: stromRef }
	});
	const spezRef: PDFRef = ctx.register(spez);

	const katalog = doc.catalog;
	const namen = (katalog.lookupMaybe(PDFName.of('Names'), PDFDict) ?? ctx.obj({})) as PDFDict;
	namen.set(
		PDFName.of('EmbeddedFiles'),
		ctx.obj({ Names: [PDFHexString.fromText(name), spezRef] })
	);
	katalog.set(PDFName.of('Names'), namen);
	const af = katalog.lookupMaybe(PDFName.of('AF'), PDFArray) ?? ctx.obj([]);
	af.push(spezRef);
	katalog.set(PDFName.of('AF'), af);
	katalog.set(PDFName.of('PageMode'), PDFName.of('UseAttachments'));

	// PDF/A-3b: Farbprofil, XMP (pdfaid, Factur-X samt Erweiterungsschema), Dokument-ID
	machePdfA3(doc, { dateiname: name, stufe: 'XRECHNUNG' });
	return Buffer.from(await doc.save({ useObjectStreams: false }));
}
