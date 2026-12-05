import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { anlagenMitAfa, holeAnlage, loescheAnlage, speichereAnlage } from '#lib/server/anlagen.js';
import {
	belegeAusFormular,
	belegeZu,
	entferneBeleg,
	pruefeBelege,
	eRechnungenZu
} from '#lib/server/belege.js';
import { aktivitaetenZu } from '#lib/server/aktivitaeten.js';
import { istKleinunternehmerHeute } from '#lib/server/firma.js';
import { nachbarnSortiert } from '#lib/server/blaettern.js';
import { ANLAGE_SPALTEN } from '#lib/domain/listen.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { validiereAnlage } from '#lib/domain/afa.js';
import type { Actions, PageServerLoad } from './$types';

function anlageOder404(firmaId: number, idParam: string) {
	const id = Number(idParam);
	const a = Number.isInteger(id) ? holeAnlage(db, firmaId, id) : undefined;
	if (!a) error(404, 'Anlage nicht gefunden');
	return a;
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const anlage = anlageOder404(firmaId, params.id);
	const belege = belegeZu(db, firmaId, 'anlage', anlage.id);
	return {
		anlage,
		belege,
		erechnungen: await eRechnungenZu(db, DATEN_VERZEICHNIS, belege),
		aktivitaeten: aktivitaetenZu(db, firmaId, 'anlage', anlage.id),
		kleinunternehmer: istKleinunternehmerHeute(db, firmaId, anlage.anschaffungsdatum),
		blaettern: nachbarnSortiert(
			anlagenMitAfa(db, firmaId, new Date().getFullYear(), url.searchParams.get('q') ?? ''),
			ANLAGE_SPALTEN,
			anlage.id,
			(id) => `/anlagen/${id}`,
			url.searchParams
		)
	};
};

export const actions = {
	speichern: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const a = anlageOder404(firmaId, params.id);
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
		const ergebnis = speichereAnlage(
			db,
			DATEN_VERZEICHNIS,
			firmaId,
			a.id,
			r.werte,
			belege,
			locals.nutzer!.id
		);
		return { gespeichert: true, doppelteBelege: ergebnis.doppelteBelege };
	},
	belegEntfernen: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const a = anlageOder404(firmaId, params.id);
		try {
			entferneBeleg(
				db,
				DATEN_VERZEICHNIS,
				firmaId,
				'anlage',
				a.id,
				Number((await request.formData()).get('dateiId')),
				locals.nutzer!.id
			);
		} catch (err) {
			return fail(400, { belegFehler: (err as Error).message });
		}
	},
	loeschen: ({ locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		loescheAnlage(db, DATEN_VERZEICHNIS, firmaId, anlageOder404(firmaId, params.id).id);
		redirect(303, '/anlagen');
	}
} satisfies Actions;
