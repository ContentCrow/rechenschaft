import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { speichereAnlage } from '#lib/server/anlagen.js';
import { belegeAusFormular, pruefeBelege } from '#lib/server/belege.js';
import { istKleinunternehmerHeute } from '#lib/server/firma.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { validiereAnlage } from '#lib/domain/afa.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	kleinunternehmer: istKleinunternehmerHeute(db, locals.nutzer!.firmaId)
});

export const actions = {
	speichern: async ({ request, locals }) => {
		const f = await request.formData();
		const e = Object.fromEntries(
			[...f.entries()].filter(([, v]) => typeof v === 'string')
		) as Record<string, string>;
		const r = validiereAnlage(e);
		const belege = await belegeAusFormular(f);
		const belegFehler = pruefeBelege(belege);
		if (!r.ok || belegFehler)
			return fail(400, {
				werte: e,
				fehler: { ...r.fehler, ...(belegFehler ? { belege: belegFehler } : {}) }
			});
		const a = speichereAnlage(
			db,
			DATEN_VERZEICHNIS,
			locals.nutzer!.firmaId,
			null,
			r.werte,
			belege,
			locals.nutzer!.id
		);
		redirect(303, `/anlagen/${a.id}`);
	}
} satisfies Actions;
