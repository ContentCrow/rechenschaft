/**
 * PDF einer Rechnung erzeugen und – bei abgeschlossenen Rechnungen – einmalig archivieren. Genutzt beim
 * Öffnen der Rechnung und vor dem Export für die Steuerberatung (fehlende PDFs nachholen).
 */
import { and, eq, isNull } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { rechnungen } from './db/schema';
import { protokolliere } from './aktivitaeten';
import { speichereDatei } from './dateien';
import { ladeDokument } from './dokument';
import {
	erzeugeDruckToken,
	interneUrl,
	renderePdf,
	seitenAnzahl,
	setzeMetadaten,
	ueberlagere,
	verwerfeDruckToken
} from './pdf';
import { beginneAusgabe, holeRechnung, markiereAusgegeben, type Rechnung } from './rechnungen';
import { bettePdfEin, sichereXRechnung } from './xrechnung';

/** Die Rechnung hat sich während der PDF-Erzeugung geändert (z. B. Abschluss zurückgenommen) */
export class RechnungGeaendertFehler extends Error {}

export const pdfDateiname = (r: Rechnung) =>
	`${r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung'}-${r.nummer}.pdf`;

/** Rendert die Druckansicht (Entwürfe mit Wasserzeichen), speichert nichts */
export async function erzeugeRechnungsPdf(db: DB, r: Rechnung, firmaId: number, url: URL) {
	const token = erzeugeDruckToken(r.id, firmaId);
	const basis = `${interneUrl(url)}/druck/rechnung/${r.id}?t=${token}`;
	try {
		let pdf = await renderePdf(basis);
		const seiten = await seitenAnzahl(pdf);
		if (seiten > 1)
			pdf = await ueberlagere(
				pdf,
				await renderePdf(`${basis}&ueberlagerung=${seiten}`, { hintergrund: false })
			);
		const dok = ladeDokument(db, r);
		return await setzeMetadaten(pdf, {
			titel: `${dok.titel} ${r.nummer ?? '(Entwurf)'}`,
			autor: dok.fusszeile[0]?.split('\n')[0] ?? '',
			betreff: dok.empfaenger[0]
		});
	} finally {
		verwerfeDruckToken(token);
	}
}

/**
 * Erzeugt das PDF einer abgeschlossenen Rechnung und friert es ein; liefert die Datei-ID. Während der
 * Erzeugung ist keine Rücknahme möglich, das PDF gehört zu genau dieser Abschlussfassung. Danach gilt
 * die Rechnung als ausgegeben.
 */
export async function archiviereRechnungsPdf(
	db: DB,
	datenVerzeichnis: string,
	r: Rechnung,
	firmaId: number,
	nutzerId: number,
	url: URL
): Promise<number> {
	const fertig = beginneAusgabe(r.id);
	try {
		let pdf = await erzeugeRechnungsPdf(db, r, firmaId, url);
		// E-Rechnung: dasselbe XML, das auch einzeln heruntergeladen wird, ins PDF einbetten
		const xml = sichereXRechnung(db, datenVerzeichnis, r, nutzerId);
		if (xml) pdf = await bettePdfEin(pdf, xml.inhalt);
		db.transaction((tx) => {
			const aktuell = tx
				.select({
					p: rechnungen.pdfDateiId,
					nummer: rechnungen.nummer,
					vorgang: rechnungen.abschlussVorgang
				})
				.from(rechnungen)
				.where(eq(rechnungen.id, r.id))
				.get();
			// Die Rechnung muss noch dieselbe Abschlussfassung sein wie beim Erzeugen
			if (!aktuell || aktuell.nummer !== r.nummer || aktuell.vorgang !== r.abschlussVorgang)
				throw new RechnungGeaendertFehler(
					'Die Rechnung wurde während der PDF-Erzeugung geändert. Bitte erneut öffnen.'
				);
			// Nur speichern, wenn nicht parallel schon ein PDF eingefroren wurde
			if (aktuell.p) return;
			const d = speichereDatei(tx, datenVerzeichnis, {
				firmaId,
				besitzerTyp: 'rechnung',
				besitzerId: r.id,
				art: 'rechnung_pdf',
				inhalt: pdf,
				name: pdfDateiname(r),
				mime: 'application/pdf'
			});
			tx.update(rechnungen)
				.set({ pdfDateiId: d.id })
				.where(and(eq(rechnungen.id, r.id), isNull(rechnungen.pdfDateiId)))
				.run();
			protokolliere(tx, {
				firmaId,
				bezugTyp: 'rechnung',
				bezugId: r.id,
				text: 'PDF erzeugt und archiviert',
				nutzerId
			});
		});
		// Ab hier verlässt die abgeschlossene Rechnung das Programm: keine Rücknahme mehr
		markiereAusgegeben(db, r.id);
		return holeRechnung(db, firmaId, r.id)!.pdfDateiId!;
	} finally {
		fertig();
	}
}
