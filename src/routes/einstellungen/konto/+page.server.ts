import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import {
	BESTAETIGUNG,
	loescheKonto,
	pruefeBestaetigung,
	setzeDatenZurueck
} from '#lib/server/loeschen.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	email: locals.nutzer!.email,
	woerter: BESTAETIGUNG
});

export const actions = {
	zuruecksetzen: async ({ request, locals }) => {
		const fehler = pruefeBestaetigung(await request.formData(), BESTAETIGUNG.zuruecksetzen);
		if (fehler) return fail(400, { bereich: 'zuruecksetzen', fehler });
		setzeDatenZurueck(db, DATEN_VERZEICHNIS, locals.nutzer!.firmaId);
		redirect(303, '/einstellungen?zurueckgesetzt');
	},
	loeschen: async ({ request, locals }) => {
		const fehler = pruefeBestaetigung(await request.formData(), BESTAETIGUNG.loeschen);
		if (fehler) return fail(400, { bereich: 'loeschen', fehler });
		loescheKonto(db, DATEN_VERZEICHNIS, locals.nutzer!.firmaId);
		redirect(303, '/einrichtung');
	}
} satisfies Actions;
