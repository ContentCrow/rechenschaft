import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	finanzierungenAusUrl,
	holeFinanzierung,
	loescheFinanzierung,
	speichereFinanzierung
} from '#lib/server/finanzierungen.js';
import {
	belegeAusFormular,
	belegeZu,
	entferneBeleg,
	pruefeBelege,
	eRechnungenZu
} from '#lib/server/belege.js';
import { aktivitaetenZu } from '#lib/server/aktivitaeten.js';
import { nachbarnSortiert } from '#lib/server/blaettern.js';
import { FINANZIERUNG_SPALTEN } from '#lib/domain/listen.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { validiereFinanzierung } from '#lib/domain/euer.js';
import type { Actions, PageServerLoad } from './$types';

function oder404(firmaId: number, idParam: string) {
	const id = Number(idParam);
	const f = Number.isInteger(id) ? holeFinanzierung(db, firmaId, id) : undefined;
	if (!f) error(404, 'Eintrag nicht gefunden');
	return f;
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const f = oder404(firmaId, params.id);
	const belege = belegeZu(db, firmaId, 'finanzierung', f.id);
	return {
		finanzierung: f,
		belege,
		erechnungen: await eRechnungenZu(db, DATEN_VERZEICHNIS, belege),
		aktivitaeten: aktivitaetenZu(db, firmaId, 'finanzierung', f.id),
		blaettern: nachbarnSortiert(
			finanzierungenAusUrl(db, firmaId, url),
			FINANZIERUNG_SPALTEN,
			f.id,
			(id) => `/finanzierungen/${id}`,
			url.searchParams
		)
	};
};

export const actions = {
	speichern: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const x = oder404(firmaId, params.id);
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
		const ergebnis = speichereFinanzierung(
			db,
			DATEN_VERZEICHNIS,
			firmaId,
			x.id,
			r.werte,
			belege,
			locals.nutzer!.id
		);
		return { gespeichert: true, doppelteBelege: ergebnis.doppelteBelege };
	},
	belegEntfernen: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const x = oder404(firmaId, params.id);
		try {
			entferneBeleg(
				db,
				DATEN_VERZEICHNIS,
				firmaId,
				'finanzierung',
				x.id,
				Number((await request.formData()).get('dateiId')),
				locals.nutzer!.id
			);
		} catch (err) {
			return fail(400, { belegFehler: (err as Error).message });
		}
	},
	loeschen: ({ locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		loescheFinanzierung(db, DATEN_VERZEICHNIS, firmaId, oder404(firmaId, params.id).id);
		redirect(303, '/finanzierungen');
	}
} satisfies Actions;
