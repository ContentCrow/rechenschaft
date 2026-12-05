import { db } from '#lib/server/db/index.js';
import { listeKunden } from '#lib/server/kunden.js';
import { fail } from '@sveltejs/kit';
import { archiviereKunde, holeKunde, loescheKunde } from '#lib/server/kunden.js';
import { fuerAlle, idsAus } from '#lib/server/sammel.js';
import { kundenName } from '#lib/domain/kunde.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const suche = url.searchParams.get('q') ?? '';
	const archiviert = url.searchParams.get('archiv') === '1';
	return {
		kunden: listeKunden(db, locals.nutzer!.firmaId, { suche, archiviert }),
		suche,
		archiviert,
		query: url.search
	};
};

export const actions = {
	sammel: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const aktion = String(f.get('aktion'));
		const name = (id: number) => {
			const k = holeKunde(db, firmaId, id);
			return k ? `${k.nummer} ${kundenName(k)}` : null;
		};
		if (aktion === 'archivieren' || aktion === 'wiederherstellen')
			return {
				sammel: fuerAlle(aktion, idsAus(f), name, (id) =>
					archiviereKunde(db, firmaId, id, aktion === 'archivieren')
				)
			};
		if (aktion === 'loeschen')
			return { sammel: fuerAlle(aktion, idsAus(f), name, (id) => loescheKunde(db, firmaId, id)) };
		return fail(400, { fehler: 'Unbekannte Aktion' });
	}
} satisfies Actions;
