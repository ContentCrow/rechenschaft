import { error, json } from '@sveltejs/kit';
import { MAX_BELEG_BYTES } from '#lib/server/belege.js';
import { erkenneERechnung } from '#lib/server/erechnung.js';
import { ausgabeVorschlag } from '#lib/domain/erechnung.js';
import type { RequestHandler } from './$types';

/**
 * Prüft eine ausgewählte Datei auf eine E-Rechnung (XML oder ZUGFeRD-PDF) und liefert die
 * ausgelesenen Daten samt Vorschlag für die Ausgabe. Gespeichert wird hier nichts.
 */
export const POST: RequestHandler = async ({ request }) => {
	const f = await request.formData().catch(() => null);
	const datei = f?.get('datei');
	if (!(datei instanceof File) || datei.size === 0) error(400, 'Keine Datei');
	if (datei.size > MAX_BELEG_BYTES) error(413, 'Datei größer als 15 MB');
	const inhalt = Buffer.from(await datei.arrayBuffer());
	const mime = inhalt.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : '';
	const fund = await erkenneERechnung(inhalt, mime);
	if (!fund) return json({ erkannt: false });
	if ('fehler' in fund) return json({ erkannt: false, fehler: fund.fehler, quelle: fund.quelle });
	return json({
		erkannt: true,
		quelle: fund.quelle,
		anhang: fund.anhang,
		rechnung: fund.rechnung,
		vorschlag: ausgabeVorschlag(fund.rechnung)
	});
};
