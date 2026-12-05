import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	ausgabenAusUrl,
	holeAusgabe,
	loescheAusgabe,
	NummerVergebenFehler,
	speichereAusgabe
} from '#lib/server/ausgaben.js';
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
import { AUSGABE_SPALTEN } from '#lib/domain/listen.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { ausgabeHinweise, validiereAusgabe } from '#lib/domain/ausgabe.js';
import type { Actions, PageServerLoad } from './$types';

function ausgabeOder404(firmaId: number, idParam: string) {
	const id = Number(idParam);
	const a = Number.isInteger(id) ? holeAusgabe(db, firmaId, id) : undefined;
	if (!a) error(404, 'Ausgabe nicht gefunden');
	return a;
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const ausgabe = ausgabeOder404(firmaId, params.id);
	const belege = belegeZu(db, firmaId, 'ausgabe', ausgabe.id);
	return {
		ausgabe,
		hinweise: ausgabeHinweise(ausgabe),
		belege,
		erechnungen: await eRechnungenZu(db, DATEN_VERZEICHNIS, belege),
		aktivitaeten: aktivitaetenZu(db, firmaId, 'ausgabe', ausgabe.id),
		kleinunternehmer: istKleinunternehmerHeute(db, firmaId, ausgabe.belegdatum),
		blaettern: nachbarnSortiert(
			ausgabenAusUrl(db, firmaId, url).liste,
			AUSGABE_SPALTEN,
			ausgabe.id,
			(id) => `/ausgaben/${id}`,
			url.searchParams
		)
	};
};

export const actions = {
	speichern: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const a = ausgabeOder404(firmaId, params.id);
		const f = await request.formData();
		const e = Object.fromEntries(
			[...f.entries()].filter(([, v]) => typeof v === 'string')
		) as Record<string, string>;
		const r = validiereAusgabe(e);
		const belege = await belegeAusFormular(f);
		const belegFehler = pruefeBelege(belege);
		if (!r.ok || belegFehler)
			return fail(400, {
				werte: e,
				fehler: { ...r.fehler, ...(belegFehler ? { belege: belegFehler } : {}) }
			});
		let ergebnis;
		try {
			ergebnis = speichereAusgabe(
				db,
				DATEN_VERZEICHNIS,
				firmaId,
				a.id,
				r.werte,
				belege,
				locals.nutzer!.id
			);
		} catch (err) {
			if (err instanceof NummerVergebenFehler)
				return fail(400, { werte: e, fehler: { nummer: err.message } });
			throw err;
		}
		return { gespeichert: true, doppelteBelege: ergebnis.doppelteBelege };
	},
	belegEntfernen: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const a = ausgabeOder404(firmaId, params.id);
		const dateiId = Number((await request.formData()).get('dateiId'));
		try {
			entferneBeleg(db, DATEN_VERZEICHNIS, firmaId, 'ausgabe', a.id, dateiId, locals.nutzer!.id);
		} catch (err) {
			return fail(400, { belegFehler: (err as Error).message });
		}
	},
	loeschen: ({ locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const a = ausgabeOder404(firmaId, params.id);
		loescheAusgabe(db, DATEN_VERZEICHNIS, firmaId, a.id);
		redirect(303, '/ausgaben');
	}
} satisfies Actions;
