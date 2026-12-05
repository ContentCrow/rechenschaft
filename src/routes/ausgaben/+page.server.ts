import { fail } from '@sveltejs/kit';
import { holeAusgabe, loescheAusgabe, markiereBezahlt } from '#lib/server/ausgaben.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { fuerAlle, idsAus } from '#lib/server/sammel.js';
import { db } from '#lib/server/db/index.js';
import { ausgabenAusUrl, ausgabenJahre, summeAusgaben } from '#lib/server/ausgaben.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const { filter, jahr, suche, liste } = ausgabenAusUrl(db, firmaId, url);
	return {
		ausgaben: liste,
		filter,
		jahr,
		suche,
		jahre: ausgabenJahre(db, firmaId),
		summe: summeAusgaben(liste),
		query: url.search
	};
};

export const actions = {
	sammel: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const aktion = String(f.get('aktion'));
		const name = (id: number) => holeAusgabe(db, firmaId, id)?.nummer ?? null;
		if (aktion === 'bezahlt')
			return {
				sammel: fuerAlle(aktion, idsAus(f), name, (id) => markiereBezahlt(db, firmaId, id))
			};
		if (aktion === 'loeschen')
			return {
				sammel: fuerAlle(aktion, idsAus(f), name, (id) =>
					loescheAusgabe(db, DATEN_VERZEICHNIS, firmaId, id)
				)
			};
		return fail(400, { fehler: 'Unbekannte Aktion' });
	}
} satisfies Actions;
