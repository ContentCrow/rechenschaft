import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	naechsteAusgabenNummer,
	NummerVergebenFehler,
	speichereAusgabe
} from '#lib/server/ausgaben.js';
import { belegeAusFormular, pruefeBelege } from '#lib/server/belege.js';
import { istKleinunternehmerHeute } from '#lib/server/firma.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { validiereAusgabe } from '#lib/domain/ausgabe.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	return {
		werte: { nummer: naechsteAusgabenNummer(db, firmaId), steuersatzHundertstel: 1900 },
		kleinunternehmer: istKleinunternehmerHeute(db, firmaId),
		zuletzt: url.searchParams.get('gespeichert')
	};
};

export const actions = {
	speichern: async ({ request, locals }) => {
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
		let gespeichert;
		try {
			gespeichert = speichereAusgabe(
				db,
				DATEN_VERZEICHNIS,
				locals.nutzer!.firmaId,
				null,
				r.werte,
				belege,
				locals.nutzer!.id
			);
		} catch (err) {
			if (err instanceof NummerVergebenFehler)
				return fail(400, { werte: e, fehler: { nummer: err.message } });
			throw err;
		}
		if (e.weiter)
			redirect(303, `/ausgaben/neu?gespeichert=${encodeURIComponent(gespeichert.nummer)}`);
		redirect(303, `/ausgaben/${gespeichert.id}`);
	}
} satisfies Actions;
