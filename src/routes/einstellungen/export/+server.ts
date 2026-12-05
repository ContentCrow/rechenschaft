import { db } from '#lib/server/db/index.js';
import { vollExportStrom } from '#lib/server/vollexport.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { heuteIso } from '#lib/domain/datum.js';
import type { RequestHandler } from './$types';

/** Vollständiger Export aller Daten, Einstellungen und Dateien als ZIP. */
export const GET: RequestHandler = ({ locals }) => {
	// Als Strom: Dateien werden einzeln gelesen, das Archiv liegt nie ganz im Speicher
	const { teile } = vollExportStrom(db, DATEN_VERZEICHNIS, locals.nutzer!.firmaId);
	const strom = new ReadableStream<Uint8Array>({
		pull(ctrl) {
			try {
				const t = teile.next();
				if (t.done) ctrl.close();
				else ctrl.enqueue(new Uint8Array(t.value));
			} catch (e) {
				ctrl.error(e);
			}
		}
	});
	return new Response(strom, {
		headers: {
			'Content-Type': 'application/zip',
			'Content-Disposition': `attachment; filename="Rechenschaft_Export_${heuteIso()}.zip"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
