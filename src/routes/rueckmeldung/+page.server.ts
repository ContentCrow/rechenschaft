import { randomUUID } from 'node:crypto';
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	baueMeldung,
	GRENZEN,
	leseEingabe,
	RUECKMELDUNG_EMAIL,
	sendeMeldung,
	vorschau
} from '#lib/server/rueckmeldung.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, locals }) => {
	const art = url.searchParams.get('art') === 'vorschlag' ? 'vorschlag' : 'fehler';
	return {
		art,
		email: RUECKMELDUNG_EMAIL,
		// Neue Kennung je Seitenaufruf; ein erneuter Versuch derselben Meldung behält sie (werte.id)
		meldungId: randomUUID(),
		grenzen: GRENZEN,
		vorschau: art === 'fehler' ? vorschau(db, locals.nutzer!.firmaId) : null
	};
};

export const actions = {
	senden: async ({ request, locals }) => {
		const { eingabe, fehler } = leseEingabe(await request.formData());
		if (fehler) return fail(400, { fehler, werte: eingabe });
		const meldung = baueMeldung(db, locals.nutzer!.firmaId, eingabe);
		const ergebnis = await sendeMeldung(meldung);
		if (!ergebnis.ok)
			return fail(502, { fehler: ergebnis.fehler, werte: eingabe, nichtGesendet: true });
		return { gesendet: eingabe.art };
	}
} satisfies Actions;
