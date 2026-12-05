import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { speichereFinanzierung } from '#lib/server/finanzierungen.js';
import { belegeAusFormular, pruefeBelege } from '#lib/server/belege.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { validiereFinanzierung } from '#lib/domain/euer.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({ zuletzt: url.searchParams.has('gespeichert') });

export const actions = {
	speichern: async ({ request, locals }) => {
		const f = await request.formData();
		const e = Object.fromEntries(
			[...f.entries()].filter(([, v]) => typeof v === 'string')
		) as Record<string, string>;
		const r = validiereFinanzierung(e);
		const belege = await belegeAusFormular(f);
		const belegFehler = pruefeBelege(belege);
		if (!r.ok || belegFehler)
			return fail(400, {
				werte: e,
				fehler: { ...r.fehler, ...(belegFehler ? { belege: belegFehler } : {}) }
			});
		const x = speichereFinanzierung(
			db,
			DATEN_VERZEICHNIS,
			locals.nutzer!.firmaId,
			null,
			r.werte,
			belege,
			locals.nutzer!.id
		);
		redirect(303, e.weiter ? '/finanzierungen/neu?gespeichert=1' : `/finanzierungen/${x.id}`);
	}
} satisfies Actions;
