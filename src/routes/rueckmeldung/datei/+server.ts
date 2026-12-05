import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { heuteIso } from '#lib/domain/datum.js';
import { baueMeldung, leseEingabe, meldungAlsText } from '#lib/server/rueckmeldung.js';
import type { RequestHandler } from './$types';

/** Rückweg, wenn das Senden nicht klappt: dieselbe (anonymisierte) Meldung als Textdatei */
export const POST: RequestHandler = async ({ request, locals }) => {
	const { eingabe, fehler } = leseEingabe(await request.formData());
	if (fehler) error(400, fehler);
	const text = meldungAlsText(baueMeldung(db, locals.nutzer!.firmaId, eingabe));
	const name = `Rechenschaft_${eingabe.art === 'fehler' ? 'Fehlermeldung' : 'Vorschlag'}_${heuteIso()}.txt`;
	return new Response(text, {
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'Content-Disposition': `attachment; filename="${name}"`,
			'Cache-Control': 'no-store'
		}
	});
};
