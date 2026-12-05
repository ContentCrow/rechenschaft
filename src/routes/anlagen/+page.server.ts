import { holeAnlage, loescheAnlage } from '#lib/server/anlagen.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { fuerAlle, idsAus } from '#lib/server/sammel.js';
import { db } from '#lib/server/db/index.js';
import { anlagenMitAfa } from '#lib/server/anlagen.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const jahr = new Date().getFullYear();
	return {
		jahr,
		anlagen: anlagenMitAfa(db, locals.nutzer!.firmaId, jahr, url.searchParams.get('q') ?? '')
	};
};

export const actions = {
	sammel: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		if (f.get('aktion') !== 'loeschen') return { sammel: null };
		const name = (id: number) => holeAnlage(db, firmaId, id)?.bezeichnung ?? null;
		return {
			sammel: fuerAlle('loeschen', idsAus(f), name, (id) =>
				loescheAnlage(db, DATEN_VERZEICHNIS, firmaId, id)
			)
		};
	}
} satisfies Actions;
