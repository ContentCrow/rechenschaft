import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { belegExport } from '#lib/server/belegExport.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import type { RequestHandler } from './$types';

/** Alle Belege eines Jahres als ZIP – für Steuerberatung oder Betriebsprüfung. */
export const GET: RequestHandler = ({ locals, url }) => {
	const jahr = Number(url.searchParams.get('jahr'));
	if (!Number.isInteger(jahr) || jahr < 2000 || jahr > 2100) error(400, 'Ungültiges Jahr');
	const r = belegExport(db, DATEN_VERZEICHNIS, locals.nutzer!.firmaId, jahr);
	return new Response(new Uint8Array(r.zip), {
		headers: {
			'Content-Type': 'application/zip',
			'Content-Disposition': `attachment; filename="Belege_${jahr}.zip"`,
			'Content-Length': String(r.zip.length),
			'Cache-Control': 'private, no-store'
		}
	});
};
