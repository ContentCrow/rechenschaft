import { holeFinanzierung, loescheFinanzierung } from '#lib/server/finanzierungen.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { fuerAlle, idsAus } from '#lib/server/sammel.js';
import { db } from '#lib/server/db/index.js';
import { finanzierungenAusUrl, finanzierungsJahre } from '#lib/server/finanzierungen.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const jahr = Number(url.searchParams.get('jahr')) || null;
	return {
		jahr,
		jahre: finanzierungsJahre(db, firmaId),
		liste: finanzierungenAusUrl(db, firmaId, url),
		query: url.search
	};
};

export const actions = {
	sammel: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		if (f.get('aktion') !== 'loeschen') return { sammel: null };
		const name = (id: number) => {
			const x = holeFinanzierung(db, firmaId, id);
			return x ? x.datum.split('-').reverse().join('.') : null;
		};
		return {
			sammel: fuerAlle('loeschen', idsAus(f), name, (id) =>
				loescheFinanzierung(db, DATEN_VERZEICHNIS, firmaId, id)
			)
		};
	}
} satisfies Actions;
