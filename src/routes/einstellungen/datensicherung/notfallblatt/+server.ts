import { erzeugeDruckToken, interneUrl, renderePdf, verwerfeDruckToken } from '#lib/server/pdf.js';
import type { RequestHandler } from './$types';

/**
 * Notfallblatt als PDF zum Ausdrucken. Bewusst ein Download: Es soll auf Papier, nicht dauerhaft
 * als Datei neben den Daten liegen (die Seite sagt das).
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const token = erzeugeDruckToken(0, locals.nutzer!.firmaId, 'notfallblatt');
	try {
		const pdf = await renderePdf(`${interneUrl(url)}/druck/notfallblatt?t=${token}`);
		return new Response(new Uint8Array(pdf), {
			headers: {
				'Content-Type': 'application/pdf',
				'Content-Disposition': 'attachment; filename="Rechenschaft_Notfallblatt.pdf"',
				'Cache-Control': 'no-store'
			}
		});
	} finally {
		verwerfeDruckToken(token);
	}
};
