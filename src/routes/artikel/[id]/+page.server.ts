import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	archiviereArtikel,
	einheitenListe,
	holeArtikel,
	loescheArtikel,
	speichereArtikel
} from '#lib/server/artikel.js';
import { NummerVergebenFehler } from '#lib/server/kunden.js';
import { istKleinunternehmerHeute } from '#lib/server/firma.js';
import { validiereArtikel } from '#lib/domain/artikel.js';
import { listeArtikel } from '#lib/server/artikel.js';
import { nachbarnSortiert } from '#lib/server/blaettern.js';
import { ARTIKEL_SPALTEN } from '#lib/domain/listen.js';
import type { Actions, PageServerLoad } from './$types';

function artikelOder404(firmaId: number, idParam: string) {
	const id = Number(idParam);
	const a = Number.isInteger(id) ? holeArtikel(db, firmaId, id) : undefined;
	if (!a) error(404, 'Artikel nicht gefunden');
	return a;
}

export const load: PageServerLoad = ({ locals, params, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const artikel = artikelOder404(firmaId, params.id);
	return {
		artikel,
		blaettern: nachbarnSortiert(
			listeArtikel(db, firmaId, {
				suche: url.searchParams.get('q') ?? '',
				archiviert: url.searchParams.get('archiv') === '1'
			}),
			ARTIKEL_SPALTEN,
			artikel.id,
			(id) => `/artikel/${id}`,
			url.searchParams
		),
		einheiten: einheitenListe(db, firmaId),
		kleinunternehmer: istKleinunternehmerHeute(db, firmaId)
	};
};

export const actions = {
	speichern: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const a = artikelOder404(firmaId, params.id);
		const e = Object.fromEntries((await request.formData()).entries()) as Record<string, string>;
		const r = validiereArtikel(e);
		if (!r.ok) return fail(400, { werte: { ...r.werte, preis: e.preis }, fehler: r.fehler });
		try {
			speichereArtikel(db, firmaId, a.id, r.werte);
		} catch (err) {
			if (err instanceof NummerVergebenFehler)
				return fail(400, {
					werte: { ...r.werte, preis: e.preis },
					fehler: { nummer: err.message }
				});
			throw err;
		}
		return { gespeichert: true };
	},
	archivieren: ({ locals, params }) => {
		const a = artikelOder404(locals.nutzer!.firmaId, params.id);
		archiviereArtikel(db, locals.nutzer!.firmaId, a.id, a.archiviertAm === null);
	},
	loeschen: ({ locals, params }) => {
		const a = artikelOder404(locals.nutzer!.firmaId, params.id);
		try {
			loescheArtikel(db, locals.nutzer!.firmaId, a.id);
		} catch (err) {
			return fail(400, { loeschFehler: (err as Error).message });
		}
		redirect(303, '/artikel');
	}
} satisfies Actions;
