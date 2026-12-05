import { fuerAlle, idsAus } from '#lib/server/sammel.js';
import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	erstelleEntwurf,
	holeRechnung,
	listeRechnungen,
	loescheEntwurf
} from '#lib/server/rechnungen.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	rechnungen: listeRechnungen(db, locals.nutzer!.firmaId)
});

export const actions = {
	sammel: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		if (f.get('aktion') !== 'loeschen') return { sammel: null };
		const name = (id: number) => {
			const r = holeRechnung(db, firmaId, id);
			return r
				? (r.nummer ?? `Entwurf vom ${r.rechnungsdatum.split('-').reverse().join('.')}`)
				: null;
		};
		return {
			sammel: fuerAlle('loeschen', idsAus(f), name, (id) => loescheEntwurf(db, firmaId, id))
		};
	},

	neu: ({ locals, url }) => {
		const kundeId = Number(url.searchParams.get('kunde')) || null;
		const r = erstelleEntwurf(db, locals.nutzer!.firmaId, locals.nutzer!.id, kundeId);
		redirect(303, `/rechnungen/${r.id}/bearbeiten`);
	}
} satisfies Actions;
