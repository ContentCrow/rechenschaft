import { error } from '@sveltejs/kit';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { rechnungen } from '#lib/server/db/schema.js';
import { beginneAusgabe, holeRechnung, markiereAusgegeben } from '#lib/server/rechnungen.js';
import {
	erzeugeDruckToken,
	interneUrl,
	renderePdf,
	seitenAnzahl,
	setzeMetadaten,
	ueberlagere,
	verwerfeDruckToken
} from '#lib/server/pdf.js';
import { ladeDokument } from '#lib/server/dokument.js';
import { leseDatei, speichereDatei } from '#lib/server/dateien.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { protokolliere } from '#lib/server/aktivitaeten.js';
import { bettePdfEin, sichereXRechnung } from '#lib/server/xrechnung.js';
import type { RequestHandler } from './$types';

function antwort(inhalt: Buffer, dateiname: string, inline: boolean) {
	return new Response(new Uint8Array(inhalt), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${dateiname}"`,
			'Cache-Control': 'private, no-store'
		}
	});
}

async function erzeuge(r: NonNullable<ReturnType<typeof holeRechnung>>, firmaId: number, url: URL) {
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
 * PDF einer Rechnung.
 * - Entwurf: wird jedes Mal frisch erzeugt (mit Wasserzeichen), nicht gespeichert.
 * - Abgeschlossen: beim ersten Abruf erzeugt und eingefroren; danach immer exakt diese Datei.
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const r = holeRechnung(db, firmaId, Number(params.id));
	if (!r) error(404, 'Rechnung nicht gefunden');
	const inline = url.searchParams.get('anzeigen') === '1';
	const art = r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung';

	// Aus invoiz importiert: immer das archivierte Original ausliefern
	if (r.quelle === 'import') {
		if (!r.originalPdfDateiId)
			error(404, 'Zu dieser importierten Rechnung gibt es kein Original-PDF.');
		const { inhalt, unveraendert } = leseDatei(db, DATEN_VERZEICHNIS, r.originalPdfDateiId);
		if (!unveraendert)
			error(
				500,
				'Das archivierte Original-PDF wurde verändert (Prüfsumme stimmt nicht). Bitte Backup prüfen.'
			);
		return antwort(inhalt, `${art}-${r.nummer}.pdf`, inline);
	}

	if (!r.nummer) {
		const pdf = await erzeuge(r, firmaId, url);
		return antwort(pdf, `Entwurf-${art}.pdf`, inline);
	}
	const dateiname = `${art}-${r.nummer}.pdf`;

	if (r.pdfDateiId) {
		const { inhalt, unveraendert } = leseDatei(db, DATEN_VERZEICHNIS, r.pdfDateiId);
		if (!unveraendert)
			error(
				500,
				'Die gespeicherte PDF-Datei wurde verändert (Prüfsumme stimmt nicht). Bitte Backup prüfen.'
			);
		protokolliere(db, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: r.id,
			text: inline ? 'PDF angezeigt' : 'PDF heruntergeladen',
			nutzerId: locals.nutzer!.id
		});
		markiereAusgegeben(db, r.id);
		return antwort(inhalt, dateiname, inline);
	}

	// Während der Erzeugung ist keine Rücknahme möglich; das PDF gehört zu genau dieser Abschlussfassung
	const fertig = beginneAusgabe(r.id);
	try {
		return await erzeugeUndArchiviere(r, firmaId, url, locals.nutzer!.id, dateiname, inline);
	} finally {
		fertig();
	}
};

async function erzeugeUndArchiviere(
	r: NonNullable<ReturnType<typeof holeRechnung>>,
	firmaId: number,
	url: URL,
	nutzerId: number,
	dateiname: string,
	inline: boolean
) {
	let pdf = await erzeuge(r, firmaId, url);
	// E-Rechnung: dasselbe XML, das auch einzeln heruntergeladen wird, ins PDF einbetten
	const xml = sichereXRechnung(db, DATEN_VERZEICHNIS, r, nutzerId);
	if (xml) pdf = await bettePdfEin(pdf, xml.inhalt);
	db.transaction((tx) => {
		const aktuell = tx
			.select({
				p: rechnungen.pdfDateiId,
				nummer: rechnungen.nummer,
				status: rechnungen.status,
				vorgang: rechnungen.abschlussVorgang
			})
			.from(rechnungen)
			.where(eq(rechnungen.id, r.id))
			.get();
		// Die Rechnung muss noch dieselbe Abschlussfassung sein wie beim Erzeugen
		if (!aktuell || aktuell.nummer !== r.nummer || aktuell.vorgang !== r.abschlussVorgang)
			error(409, 'Die Rechnung wurde während der PDF-Erzeugung geändert. Bitte erneut öffnen.');
		// Nur speichern, wenn nicht parallel schon ein PDF eingefroren wurde
		if (aktuell.p) return;
		const d = speichereDatei(tx, DATEN_VERZEICHNIS, {
			firmaId,
			besitzerTyp: 'rechnung',
			besitzerId: r.id,
			art: 'rechnung_pdf',
			inhalt: pdf,
			name: dateiname,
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
	const gespeichert = holeRechnung(db, firmaId, r.id)!;
	// Ab hier verlässt die abgeschlossene Rechnung das Programm: keine Rücknahme mehr
	markiereAusgegeben(db, r.id);
	return antwort(
		leseDatei(db, DATEN_VERZEICHNIS, gespeichert.pdfDateiId!).inhalt,
		dateiname,
		inline
	);
}
