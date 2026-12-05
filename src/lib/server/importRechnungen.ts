import { readdirSync, rmSync, statSync } from 'node:fs';
import { leseImportDatei } from './importDatei';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { kunden, rechnungen, zahlungen } from './db/schema';
import { leseExcel } from './import';
import { pdfZeilen } from './pdfText';
import { sha256, speichereDatei } from './dateien';
import { zieheZaehlerNach } from './nummern';
import { protokolliere } from './aktivitaeten';
import {
	nummerAusDateiname,
	parseInvoizPdfText,
	parseInvoizRechnungsliste,
	type PdfDaten,
	type TabellenZeile
} from '#lib/domain/import/invoizRechnungen.js';

export const SITZUNG_MUSTER = /^[0-9a-f-]{36}$/;
export const ZAHLUNG_IMPORT_NOTIZ =
	'Import aus invoiz – tatsächliches Zahlungsdatum unbekannt, bitte prüfen';

export function importOrdner(basis: string, sitzung: string) {
	if (!SITZUNG_MUSTER.test(sitzung)) throw new Error('Ungültige Import-Sitzung');
	return join(basis, 'import-tmp', sitzung);
}

/**
 * Nicht abgeschlossene Import-Sitzungen entfernen: im Betrieb die älter als 1 Tag, beim Start der
 * App alle (`hoechstAlterMs = 0`) – eine Sitzung überlebt keinen Neustart.
 */
export function raeumeImportOrdnerAuf(basis: string, hoechstAlterMs = 86_400_000) {
	const wurzel = join(basis, 'import-tmp');
	try {
		for (const d of readdirSync(wurzel)) {
			const p = join(wurzel, d);
			if (Date.now() - statSync(p).mtimeMs >= hoechstAlterMs)
				rmSync(p, { recursive: true, force: true });
		}
	} catch {
		/* Ordner existiert noch nicht */
	}
}

interface PdfDatei {
	datei: string;
	daten: PdfDaten;
	lesbar: boolean;
}

export interface ImportEintrag {
	nummer: string;
	zeile: TabellenZeile;
	aktion: 'neu' | 'pdf-nachreichen' | 'vorhanden' | 'uebersprungen' | 'fehler';
	kunde: { id: number; nummer: string; name: string } | null;
	kundennummer: string | null;
	pdf: string | null;
	stornoPdf: {
		datei: string;
		nummer: string;
		datum: string | null;
		bruttoCent: number | null;
	} | null;
	fehler: string[];
	hinweise: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export async function analysiere(db: DB, firmaId: number, ordner: string) {
	const dateien = readdirSync(ordner).sort();
	const xlsx = dateien.filter((d) => /\.xlsx$/i.test(d));
	const allgemein: string[] = [];
	if (xlsx.length === 0) allgemein.push('Es wurde keine Rechnungsliste (.xlsx) hochgeladen.');
	if (xlsx.length > 1)
		allgemein.push(`Mehrere Tabellen hochgeladen – verwendet wird „${xlsx[0]}“.`);
	const tabelle = xlsx.length
		? parseInvoizRechnungsliste(await leseExcel(leseImportDatei(join(ordner, xlsx[0]))))
		: [];

	// PDFs lesen
	const pdfs: PdfDatei[] = [];
	for (const d of dateien.filter((x) => /\.pdf$/i.test(x))) {
		let daten: PdfDaten = {
			nummer: null,
			kundennummer: null,
			rechnungsdatum: null,
			storno: false,
			stornoZu: null,
			bruttoCent: null
		};
		let lesbar = true;
		try {
			daten = parseInvoizPdfText(await pdfZeilen(leseImportDatei(join(ordner, d))));
		} catch {
			lesbar = false;
		}
		if (!daten.nummer) {
			const n = nummerAusDateiname(d);
			if (n)
				daten = {
					...daten,
					nummer: n.nummer,
					storno: n.storno,
					stornoZu: n.storno ? n.nummer.replace(/-S$/, '') : null
				};
		}
		pdfs.push({ datei: d, daten, lesbar });
	}
	const rechnungsPdfs = new Map<string, PdfDatei>();
	const stornoPdfs = new Map<string, PdfDatei>();
	const benutzt = new Set<string>();
	for (const p of pdfs) {
		if (!p.daten.nummer) continue;
		const ziel = p.daten.storno ? stornoPdfs : rechnungsPdfs;
		const schluessel = p.daten.storno
			? (p.daten.stornoZu ?? p.daten.nummer.replace(/-S$/, ''))
			: p.daten.nummer;
		if (ziel.has(schluessel))
			allgemein.push(`„${p.datei}“ doppelt (Nr. ${p.daten.nummer}) – wird ignoriert.`);
		else ziel.set(schluessel, p);
	}

	const vorhanden = new Map(
		db
			.select()
			.from(rechnungen)
			.where(eq(rechnungen.firmaId, firmaId))
			.all()
			.map((r) => [r.nummer, r])
	);
	const alleKunden = db.select().from(kunden).where(eq(kunden.firmaId, firmaId)).all();
	const kundeNachNr = new Map(alleKunden.map((k) => [k.nummer, k]));
	const kundenName = (k: (typeof alleKunden)[number]) =>
		k.typ === 'firma' ? k.firmenname : [k.vorname, k.nachname].filter(Boolean).join(' ');
	const kundeNachName = new Map(alleKunden.map((k) => [norm(kundenName(k)), k]));

	const eintraege: ImportEintrag[] = tabelle.map((zeile) => {
		const pdf = rechnungsPdfs.get(zeile.nummer) ?? null;
		const storno = stornoPdfs.get(zeile.nummer) ?? null;
		if (pdf) benutzt.add(pdf.datei);
		if (storno) benutzt.add(storno.datei);
		const kundennummer = zeile.kundennummer || pdf?.daten.kundennummer || null;
		const k =
			(kundennummer ? kundeNachNr.get(kundennummer) : undefined) ??
			kundeNachName.get(norm(zeile.kunde));
		const fehler = [...zeile.fehler];
		const hinweise: string[] = [];
		if (!k) hinweise.push('Kein passender Kunde gefunden – wird ohne Verknüpfung importiert.');
		else if (norm(kundenName(k)) !== norm(zeile.kunde))
			hinweise.push(`Zugeordnet über Kunden-Nr. ${k.nummer} (heute: „${kundenName(k)}“).`);
		if (!pdf) hinweise.push('Kein PDF – nur Daten aus der Tabelle.');
		else if (!pdf.lesbar) hinweise.push('PDF nicht lesbar – Zuordnung über den Dateinamen.');
		if (pdf?.daten.bruttoCent != null && pdf.daten.bruttoCent !== zeile.bruttoCent)
			hinweise.push('Betrag im PDF weicht von der Tabelle ab – bitte prüfen.');
		if (zeile.status === 'storniert' && !storno) hinweise.push('Storno-PDF fehlt.');
		if (zeile.status === 'bezahlt')
			hinweise.push('Zahlungsdatum unbekannt (wird auf das Rechnungsdatum gesetzt).');
		const bestand = vorhanden.get(zeile.nummer);
		let aktion: ImportEintrag['aktion'] = 'neu';
		if (fehler.length) aktion = 'fehler';
		else if (zeile.status === 'entwurf') {
			aktion = 'uebersprungen';
			hinweise.push('Entwürfe werden nicht importiert.');
		} else if (bestand) {
			const fehltPdf =
				bestand.quelle === 'import' &&
				((pdf && !bestand.originalPdfDateiId) || (storno && !vorhanden.get(storno.daten.nummer!)));
			aktion = fehltPdf ? 'pdf-nachreichen' : 'vorhanden';
		}
		return {
			nummer: zeile.nummer,
			zeile,
			aktion,
			kunde: k ? { id: k.id, nummer: k.nummer, name: kundenName(k) } : null,
			kundennummer,
			pdf: pdf?.datei ?? null,
			stornoPdf: storno
				? {
						datei: storno.datei,
						nummer: storno.daten.nummer!,
						datum: storno.daten.rechnungsdatum,
						bruttoCent: storno.daten.bruttoCent
					}
				: null,
			fehler,
			hinweise
		};
	});
	const ungenutzt = pdfs
		.filter((p) => !benutzt.has(p.datei))
		.map((p) => ({
			datei: p.datei,
			grund: p.daten.nummer
				? `Nr. ${p.daten.nummer} steht nicht in der Tabelle`
				: 'Keine Rechnungsnummer erkannt'
		}));
	return { eintraege, ungenutzt, allgemein, tabelle: xlsx[0] ?? null, anzahlPdfs: pdfs.length };
}

export type Analyse = Awaited<ReturnType<typeof analysiere>>;

export async function importiere(
	db: DB,
	firmaId: number,
	basis: string,
	ordner: string,
	nutzerId: number | null
) {
	const a = await analysiere(db, firmaId, ordner);
	const lies = (d: string) => leseImportDatei(join(ordner, d));
	const ergebnis = { rechnungen: 0, stornos: 0, pdfs: 0, nachgereicht: 0 };
	db.transaction((tx) => {
		const pdfSpeichern = (
			datei: string,
			besitzerId: number,
			art: 'original_pdf' | 'storno_pdf'
		) => {
			const inhalt = lies(datei);
			ergebnis.pdfs++;
			return speichereDatei(tx, basis, {
				firmaId,
				besitzerTyp: 'rechnung',
				besitzerId,
				art,
				inhalt,
				name: datei,
				mime: 'application/pdf'
			}).id;
		};
		const stornoAnlegen = (e: ImportEintrag, originalId: number, snapshot: unknown) => {
			const s = e.stornoPdf!;
			const r = tx
				.insert(rechnungen)
				.values({
					firmaId,
					typ: 'storno',
					status: 'storniert',
					nummer: s.nummer,
					kundeId: e.kunde?.id ?? null,
					rechnungsdatum: s.datum ?? e.zeile.rechnungsdatum,
					titel: 'Stornorechnung',
					summeNettoCent: s.bruttoCent ?? -e.zeile.bruttoCent,
					summeBruttoCent: s.bruttoCent ?? -e.zeile.bruttoCent,
					kundeSnapshot: snapshot,
					abgeschlossenAm: new Date(),
					quelle: 'import',
					stornoZuId: originalId
				})
				.returning()
				.get();
			tx.update(rechnungen)
				.set({ originalPdfDateiId: pdfSpeichern(s.datei, r.id, 'storno_pdf') })
				.where(eq(rechnungen.id, r.id))
				.run();
			protokolliere(tx, {
				firmaId,
				bezugTyp: 'rechnung',
				bezugId: r.id,
				text: 'Aus invoiz importiert',
				nutzerId
			});
			ergebnis.stornos++;
		};

		for (const e of a.eintraege) {
			if (e.aktion === 'neu') {
				const z = e.zeile;
				const snapshot = {
					nummer: e.kunde?.nummer ?? e.kundennummer ?? '',
					typ: 'firma',
					firmenname: z.kunde,
					namenszusatz: '',
					strasse: '',
					plz: '',
					ort: '',
					land: 'DE'
				};
				const r = tx
					.insert(rechnungen)
					.values({
						firmaId,
						typ: 'rechnung',
						status: z.status as 'offen' | 'bezahlt' | 'storniert',
						nummer: z.nummer,
						kundeId: e.kunde?.id ?? null,
						rechnungsdatum: z.rechnungsdatum,
						faelligAm: z.faelligAm,
						titel: 'Rechnung',
						summeNettoCent: z.bruttoCent,
						summeBruttoCent: z.bruttoCent,
						kundeSnapshot: snapshot,
						abgeschlossenAm: new Date(),
						quelle: 'import'
					})
					.returning()
					.get();
				const bezahlt =
					z.status === 'bezahlt'
						? z.bruttoCent
						: z.status === 'offen'
							? z.bruttoCent - z.offenCent
							: 0;
				if (bezahlt > 0)
					tx.insert(zahlungen)
						.values({
							rechnungId: r.id,
							datum: z.rechnungsdatum,
							betragCent: bezahlt,
							notiz: ZAHLUNG_IMPORT_NOTIZ
						})
						.run();
				if (e.pdf)
					tx.update(rechnungen)
						.set({ originalPdfDateiId: pdfSpeichern(e.pdf, r.id, 'original_pdf') })
						.where(eq(rechnungen.id, r.id))
						.run();
				protokolliere(tx, {
					firmaId,
					bezugTyp: 'rechnung',
					bezugId: r.id,
					text: 'Aus invoiz importiert',
					nutzerId
				});
				ergebnis.rechnungen++;
				if (e.stornoPdf) stornoAnlegen(e, r.id, snapshot);
				zieheZaehlerNach(tx, firmaId, 'rechnung', z.nummer);
			} else if (e.aktion === 'pdf-nachreichen') {
				const r = tx
					.select()
					.from(rechnungen)
					.where(and(eq(rechnungen.firmaId, firmaId), eq(rechnungen.nummer, e.nummer)))
					.get()!;
				if (e.pdf && !r.originalPdfDateiId) {
					tx.update(rechnungen)
						.set({ originalPdfDateiId: pdfSpeichern(e.pdf, r.id, 'original_pdf') })
						.where(eq(rechnungen.id, r.id))
						.run();
					protokolliere(tx, {
						firmaId,
						bezugTyp: 'rechnung',
						bezugId: r.id,
						text: 'Original-PDF nachgereicht',
						nutzerId
					});
				}
				const hatStorno =
					e.stornoPdf &&
					tx
						.select()
						.from(rechnungen)
						.where(and(eq(rechnungen.firmaId, firmaId), eq(rechnungen.nummer, e.stornoPdf.nummer)))
						.get();
				if (e.stornoPdf && !hatStorno) stornoAnlegen(e, r.id, r.kundeSnapshot);
				ergebnis.nachgereicht++;
			}
		}
	});
	rmSync(ordner, { recursive: true, force: true });
	return ergebnis;
}

export { sha256 };
