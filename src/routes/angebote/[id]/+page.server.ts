import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	AngebotNichtBearbeitbar,
	angebotDokumentEingabe,
	anzeigeStatus,
	holeAngebot,
	kopiereAngebot,
	lehneAngebotAb,
	loescheAngebotsentwurf,
	nimmAngebotAn,
	oeffneAngebotWieder,
	rechnungAusAngebot,
	rechnungenZumVerknuepfen,
	schliesseAngebotAb
} from '#lib/server/angebote.js';
import { holeRechnung } from '#lib/server/rechnungen.js';
import { ladeAngebotDokument } from '#lib/server/dokument.js';
import { kundenName } from '#lib/domain/kunde.js';
import { pruefeAbschluss, type KundeDaten } from '#lib/domain/rechnung.js';
import { heuteIso } from '#lib/domain/datum.js';
import type { Actions, PageServerLoad } from './$types';

function angebotOder404(firmaId: number, id: string) {
	const a = holeAngebot(db, firmaId, Number(id));
	if (!a) error(404, 'Angebot nicht gefunden');
	return a;
}

export const load: PageServerLoad = ({ locals, params }) => {
	const firmaId = locals.nutzer!.firmaId;
	const a = angebotOder404(firmaId, params.id);
	const eingabe = angebotDokumentEingabe(db, a);
	const r = a.rechnungId ? holeRechnung(db, firmaId, a.rechnungId) : null;
	return {
		angebot: a,
		status: anzeigeStatus(a),
		heute: heuteIso(),
		dok: ladeAngebotDokument(db, a),
		pruefung: a.status === 'entwurf' ? pruefeAbschluss(eingabe) : null,
		kunde: eingabe.kunde ? { id: a.kundeId, name: kundenName(eingabe.kunde as KundeDaten) } : null,
		rechnung: r ? { id: r.id, nummer: r.nummer, status: r.status } : null,
		rechnungen: rechnungenZumVerknuepfen(db, firmaId, a.kundeId)
	};
};

const fehlerAus = (e: unknown) => fail(400, { fehler: (e as Error).message });

export const actions = {
	abschliessen: ({ locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const a = angebotOder404(firmaId, params.id);
		try {
			const r = schliesseAngebotAb(db, firmaId, a.id);
			if (!r.ok) return fail(400, { fehler: r.fehler.join(' ') });
			return { abgeschlossen: r.nummer };
		} catch (e) {
			return fehlerAus(e);
		}
	},
	loeschen: ({ locals, params }) => {
		try {
			loescheAngebotsentwurf(db, locals.nutzer!.firmaId, Number(params.id));
		} catch (e) {
			return fehlerAus(e);
		}
		redirect(303, '/angebote');
	},
	kopieren: ({ locals, params }) => {
		const id = kopiereAngebot(db, locals.nutzer!.firmaId, Number(params.id));
		redirect(303, `/angebote/${id}/bearbeiten`);
	},
	annehmen: async ({ locals, params, request }) => {
		const f = await request.formData();
		const wahl = String(f.get('rechnung') ?? 'neu');
		let rechnungId: number;
		try {
			rechnungId = nimmAngebotAn(db, locals.nutzer!.firmaId, locals.nutzer!.id, Number(params.id), {
				datum: String(f.get('datum') ?? ''),
				rechnung: wahl === 'neu' ? 'neu' : Number(wahl)
			});
		} catch (e) {
			return fehlerAus(e);
		}
		// neue Rechnung → gleich in den Editor
		if (wahl === 'neu') redirect(303, `/rechnungen/${rechnungId}/bearbeiten`);
		return { angenommen: true };
	},
	ablehnen: async ({ locals, params, request }) => {
		const f = await request.formData();
		try {
			lehneAngebotAb(
				db,
				locals.nutzer!.firmaId,
				Number(params.id),
				String(f.get('datum') ?? ''),
				String(f.get('notiz') ?? '')
			);
		} catch (e) {
			return fehlerAus(e);
		}
		return { abgelehnt: true };
	},
	wiederOeffnen: ({ locals, params }) => {
		oeffneAngebotWieder(db, locals.nutzer!.firmaId, Number(params.id));
		return { geoeffnet: true };
	},
	rechnungErstellen: ({ locals, params }) => {
		let id: number;
		try {
			id = rechnungAusAngebot(db, locals.nutzer!.firmaId, locals.nutzer!.id, Number(params.id));
		} catch (e) {
			if (e instanceof AngebotNichtBearbeitbar) return fail(400, { fehler: e.message });
			throw e;
		}
		redirect(303, `/rechnungen/${id}/bearbeiten`);
	}
} satisfies Actions;
