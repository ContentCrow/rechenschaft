import { fail } from '@sveltejs/kit';
import { archiviereArtikel, holeArtikel, loescheArtikel } from '#lib/server/artikel.js';
import { fuerAlle, idsAus } from '#lib/server/sammel.js';
import { db } from '#lib/server/db/index.js';
import { listeArtikel } from '#lib/server/artikel.js';
import { istKleinunternehmerHeute } from '#lib/server/firma.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const suche = url.searchParams.get('q') ?? '';
	const archiviert = url.searchParams.get('archiv') === '1';
	return {
		artikel: listeArtikel(db, firmaId, { suche, archiviert }),
		suche,
		archiviert,
		query: url.search,
		kleinunternehmer: istKleinunternehmerHeute(db, firmaId)
	};
};

export const actions = {
	sammel: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const aktion = String(f.get('aktion'));
		const name = (id: number) => {
			const a = holeArtikel(db, firmaId, id);
			return a ? `${a.nummer} ${a.bezeichnung}` : null;
		};
		if (aktion === 'archivieren' || aktion === 'wiederherstellen')
			return {
				sammel: fuerAlle(aktion, idsAus(f), name, (id) =>
					archiviereArtikel(db, firmaId, id, aktion === 'archivieren')
				)
			};
		if (aktion === 'loeschen')
			return { sammel: fuerAlle(aktion, idsAus(f), name, (id) => loescheArtikel(db, firmaId, id)) };
		return fail(400, { fehler: 'Unbekannte Aktion' });
	}
} satisfies Actions;
