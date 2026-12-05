import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	NummerVergebenFehler,
	speichereKunde,
	zahlungsbedingungenListe
} from '#lib/server/kunden.js';
import { naechsteNummerVorschau } from '#lib/server/nummern.js';
import { validiereKunde } from '#lib/domain/kunde.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const firmaId = locals.nutzer!.firmaId;
	return {
		werte: { typ: 'firma', land: 'DE', nummer: naechsteNummerVorschau(db, firmaId, 'kunde') },
		zahlungsbedingungen: zahlungsbedingungenListe(db, firmaId)
	};
};

export const actions = {
	speichern: async ({ request, locals }) => {
		const eingabe = Object.fromEntries((await request.formData()).entries()) as Record<
			string,
			string
		>;
		const r = validiereKunde(eingabe);
		if (!r.ok)
			return fail(400, { werte: { ...r.werte, rabatt: eingabe.rabatt }, fehler: r.fehler });
		try {
			const k = speichereKunde(db, locals.nutzer!.firmaId, null, r.werte);
			redirect(303, `/kunden/${k.id}`);
		} catch (e) {
			if (e instanceof NummerVergebenFehler)
				return fail(400, { werte: r.werte, fehler: { nummer: e.message } });
			throw e;
		}
	}
} satisfies Actions;
