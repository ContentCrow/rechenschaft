import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { holeRechnung, markiereAusgegeben } from '#lib/server/rechnungen.js';
import { leseDatei } from '#lib/server/dateien.js';
import { inhaltsDisposition } from '#lib/server/dateiname.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { protokolliere } from '#lib/server/aktivitaeten.js';
import {
	archiviereRechnungsPdf,
	erzeugeRechnungsPdf,
	pdfDateiname,
	RechnungGeaendertFehler
} from '#lib/server/rechnungPdf.js';
import type { RequestHandler } from './$types';

function antwort(inhalt: Buffer, dateiname: string, inline: boolean) {
	return new Response(new Uint8Array(inhalt), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': inhaltsDisposition(dateiname, inline),
			'Cache-Control': 'private, no-store'
		}
	});
}

/**
 * PDF einer Rechnung.
 * - Entwurf: wird jedes Mal frisch erzeugt (mit Wasserzeichen), nicht gespeichert.
 * - Abgeschlossen: beim ersten Abruf erzeugt und eingefroren; danach immer exakt diese Datei.
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const { firmaId, id: nutzerId } = locals.nutzer!;
	const r = holeRechnung(db, firmaId, Number(params.id));
	if (!r) error(404, 'Rechnung nicht gefunden');
	const inline = url.searchParams.get('anzeigen') === '1';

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
		return antwort(inhalt, pdfDateiname(r), inline);
	}

	if (!r.nummer) {
		const pdf = await erzeugeRechnungsPdf(db, r, firmaId, url);
		return antwort(
			pdf,
			`Entwurf-${r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung'}.pdf`,
			inline
		);
	}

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
			nutzerId
		});
		markiereAusgegeben(db, r.id);
		return antwort(inhalt, pdfDateiname(r), inline);
	}

	try {
		const id = await archiviereRechnungsPdf(db, DATEN_VERZEICHNIS, r, firmaId, nutzerId, url);
		return antwort(leseDatei(db, DATEN_VERZEICHNIS, id).inhalt, pdfDateiname(r), inline);
	} catch (e) {
		if (e instanceof RechnungGeaendertFehler) error(409, e.message);
		throw e;
	}
};
