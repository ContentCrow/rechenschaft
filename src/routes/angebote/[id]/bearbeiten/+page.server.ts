import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { editorDaten, istKleinunternehmerAm } from '#lib/server/rechnungen.js';
import {
	AngebotNichtBearbeitbar,
	anredeVorschlag,
	holeAngebot,
	positionenZuAngebot,
	speichereAngebot
} from '#lib/server/angebote.js';
import { holeFirma } from '#lib/server/firma.js';
import { formatBetrag, formatMenge } from '#lib/domain/geld.js';
import { istIsoDatum } from '#lib/domain/datum.js';
import { parsePositionen, type PositionEingabe } from '#lib/domain/rechnung.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const firmaId = locals.nutzer!.firmaId;
	const a = holeAngebot(db, firmaId, Number(params.id));
	if (!a) error(404, 'Angebot nicht gefunden');
	if (a.status !== 'entwurf') redirect(303, `/angebote/${a.id}`);
	const positionen: PositionEingabe[] = positionenZuAngebot(db, a.id).map((p) => ({
		artikelId: p.artikelId,
		artikelnummer: p.artikelnummer,
		bezeichnung: p.bezeichnung,
		beschreibung: p.beschreibung,
		menge: formatMenge(p.mengeZehntausendstel),
		einheitName: p.einheitName,
		einheitCode: p.einheitCode,
		preis: formatBetrag(p.einzelpreisCent),
		rabatt: p.rabattHundertstel ? String(p.rabattHundertstel / 100).replace('.', ',') : ''
	}));
	const daten = editorDaten(db, firmaId);
	return {
		angebot: a,
		positionen,
		...daten,
		anredeVorschlaege: Object.fromEntries(daten.kunden.map((k) => [k.id, anredeVorschlag(k)])),
		firma: holeFirma(db, firmaId),
		kleinunternehmer: istKleinunternehmerAm(db, firmaId, a.angebotsdatum)
	};
};

export const actions = {
	speichern: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const fehler: string[] = [];
		const angebotsdatum = String(f.get('angebotsdatum') ?? '');
		const gueltigBis = String(f.get('gueltigBis') ?? '').trim() || null;
		if (!istIsoDatum(angebotsdatum)) fehler.push('Angebotsdatum ist ungültig.');
		if (gueltigBis && !istIsoDatum(gueltigBis)) fehler.push('„Gültig bis“ ist ungültig.');
		let eingaben: PositionEingabe[] = [];
		try {
			eingaben = JSON.parse(String(f.get('positionen') ?? '[]'));
		} catch {
			fehler.push('Positionen konnten nicht gelesen werden.');
		}
		const ku = istIsoDatum(angebotsdatum)
			? istKleinunternehmerAm(db, firmaId, angebotsdatum)
			: true;
		const p = parsePositionen(eingaben, ku);
		fehler.push(...Object.values(p.fehler));
		if (fehler.length) return fail(400, { fehler });
		const text = (k: string) => String(f.get(k) ?? '').trim();
		try {
			speichereAngebot(db, firmaId, Number(params.id), {
				kundeId: Number(f.get('kundeId')) || null,
				angebotsdatum,
				gueltigBis,
				titel: text('titel'),
				anrede: text('anrede'),
				einleitung: text('einleitung'),
				zahlungstext: text('zahlungstext'),
				schlusstext: text('schlusstext'),
				positionen: p.positionen
			});
		} catch (e) {
			if (e instanceof AngebotNichtBearbeitbar) redirect(303, `/angebote/${params.id}`);
			return fail(400, { fehler: [(e as Error).message] });
		}
		if (f.get('danach') === 'ansicht') redirect(303, `/angebote/${params.id}`);
		return { gespeichert: true };
	}
} satisfies Actions;
