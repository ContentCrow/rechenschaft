import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { einheitenListe, speichereArtikel } from '#lib/server/artikel.js';
import { NummerVergebenFehler } from '#lib/server/kunden.js';
import { naechsteNummerVorschau } from '#lib/server/nummern.js';
import { istKleinunternehmerHeute } from '#lib/server/firma.js';
import { validiereArtikel } from '#lib/domain/artikel.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const firmaId = locals.nutzer!.firmaId;
	const einheiten = einheitenListe(db, firmaId);
	return {
		werte: {
			nummer: naechsteNummerVorschau(db, firmaId, 'artikel'),
			steuersatzHundertstel: 1900,
			einheitId: einheiten[0]?.id ?? null
		},
		einheiten,
		kleinunternehmer: istKleinunternehmerHeute(db, firmaId)
	};
};

export const actions = {
	speichern: async ({ request, locals }) => {
		const e = Object.fromEntries((await request.formData()).entries()) as Record<string, string>;
		const r = validiereArtikel(e);
		if (!r.ok) return fail(400, { werte: { ...r.werte, preis: e.preis }, fehler: r.fehler });
		let id: number;
		try {
			id = speichereArtikel(db, locals.nutzer!.firmaId, null, r.werte).id;
		} catch (err) {
			if (err instanceof NummerVergebenFehler)
				return fail(400, {
					werte: { ...r.werte, preis: e.preis },
					fehler: { nummer: err.message }
				});
			throw err;
		}
		redirect(303, `/artikel/${id}`);
	}
} satisfies Actions;
