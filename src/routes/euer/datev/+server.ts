import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { datevExport } from '#lib/server/datevExport.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import type { RequestHandler } from './$types';

/** DATEV-Buchungsstapel eines Jahres mit allen Belegen als ZIP. */
export const GET: RequestHandler = ({ locals, url }) => {
	const jahr = Number(url.searchParams.get('jahr'));
	if (!Number.isInteger(jahr) || jahr < 2000 || jahr > 2100) error(400, 'Ungültiges Jahr');
	let r;
	try {
		r = datevExport(db, DATEN_VERZEICHNIS, locals.nutzer!.firmaId, jahr, locals.nutzer!.name);
	} catch (e) {
		error(400, (e as Error).message);
	}
	return new Response(new Uint8Array(r.zip), {
		headers: {
			'Content-Type': 'application/zip',
			'Content-Disposition': `attachment; filename="DATEV_${jahr}.zip"`,
			'Content-Length': String(r.zip.length),
			'Cache-Control': 'private, no-store'
		}
	});
};
