import { db } from '#lib/server/db/index.js';
import { exportDownload } from '#lib/server/exportStand.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { heuteIso } from '#lib/domain/datum.js';
import type { RequestHandler } from './$types';

/** Vollständiger Export aller Daten, Einstellungen und Dateien als ZIP. */
export const GET: RequestHandler = ({ locals }) => {
	// Als Strom: Dateien werden einzeln gelesen, das Archiv liegt nie ganz im Speicher
	const strom = exportDownload(db, DATEN_VERZEICHNIS, locals.nutzer!.firmaId);
	return new Response(strom, {
		headers: {
			'Content-Type': 'application/zip',
			'Content-Disposition': `attachment; filename="Rechenschaft_Export_${heuteIso()}.zip"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
