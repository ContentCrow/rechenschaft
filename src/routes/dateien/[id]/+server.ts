import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { leseDatei } from '#lib/server/dateien.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import type { RequestHandler } from './$types';

const ERLAUBT = new Set(['application/pdf', 'image/jpeg', 'image/png', 'application/xml']);

/** Belege anzeigen/herunterladen – nur angemeldet (Hook) und nur Dateien der eigenen Firma. */
export const GET: RequestHandler = ({ params, locals, url }) => {
	const id = Number(params.id);
	if (!Number.isInteger(id)) error(404, 'Datei nicht gefunden');
	let d;
	try {
		d = leseDatei(db, DATEN_VERZEICHNIS, id);
	} catch {
		error(404, 'Datei nicht gefunden');
	}
	if (d.datei.firmaId !== locals.nutzer!.firmaId || !ERLAUBT.has(d.datei.mime))
		error(404, 'Datei nicht gefunden');
	// Veränderte Datei sichtbar ablehnen (wie bei Rechnungs-PDF und XML); nur ausdrücklich mit
	// ?trotzdem=1 als Download, z. B. um den Schaden anzusehen
	if (!d.unveraendert && !url.searchParams.has('trotzdem'))
		error(
			409,
			`Die Datei „${d.datei.originalName}“ wurde verändert oder ist beschädigt (Prüfsumme stimmt nicht). Bitte aus einer Sicherung wiederherstellen.`
		);
	const name = d.datei.originalName.replace(/["\\\r\n]/g, '_');
	// XML nie im Browser darstellen (könnte Skripte enthalten) – immer als Download
	const download =
		url.searchParams.has('download') || d.datei.mime === 'application/xml' || !d.unveraendert;
	return new Response(new Uint8Array(d.inhalt), {
		headers: {
			'Content-Type': d.datei.mime,
			'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff',
			'X-Pruefsumme': d.unveraendert ? 'ok' : 'abweichend'
		}
	});
};
