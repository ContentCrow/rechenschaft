import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { holeRechnung, markiereAusgegeben } from '#lib/server/rechnungen.js';
import { inhaltsDisposition } from '#lib/server/dateiname.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { sichereXRechnung } from '#lib/server/xrechnung.js';
import type { RequestHandler } from './$types';

/** XRechnung (XML) einer abgeschlossenen E-Rechnung – immer als Download. */
export const GET: RequestHandler = ({ params, locals }) => {
	const r = holeRechnung(db, locals.nutzer!.firmaId, Number(params.id));
	if (!r) error(404, 'Rechnung nicht gefunden');
	let xml;
	try {
		xml = sichereXRechnung(db, DATEN_VERZEICHNIS, r, locals.nutzer!.id);
	} catch (e) {
		error(500, (e as Error).message);
	}
	if (!xml) error(404, 'Zu dieser Rechnung gibt es keine E-Rechnung.');
	markiereAusgegeben(db, r.id);
	return new Response(new Uint8Array(xml.inhalt), {
		headers: {
			'Content-Type': 'application/xml',
			'Content-Disposition': inhaltsDisposition(`XRechnung-${r.nummer}.xml`),
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
};
