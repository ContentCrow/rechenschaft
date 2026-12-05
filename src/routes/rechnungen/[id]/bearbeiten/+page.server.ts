import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	editorDaten,
	holeRechnung,
	istKleinunternehmerAm,
	NichtBearbeitbarFehler,
	positionenZu,
	speichereEntwurf
} from '#lib/server/rechnungen.js';
import { holeFirma } from '#lib/server/firma.js';
import { formatBetrag, formatMenge } from '#lib/domain/geld.js';
import { istIsoDatum } from '#lib/domain/datum.js';
import { parsePositionen, type PositionEingabe } from '#lib/domain/rechnung.js';
import { aktiveVereinbarungen } from '#lib/server/notizen.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const firmaId = locals.nutzer!.firmaId;
	const r = holeRechnung(db, firmaId, Number(params.id));
	if (!r) error(404, 'Rechnung nicht gefunden');
	if (r.status !== 'entwurf') redirect(303, `/rechnungen/${r.id}`);
	const positionen: PositionEingabe[] = positionenZu(db, r.id).map((p) => ({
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
	return {
		rechnung: r,
		positionen,
		...editorDaten(db, firmaId),
		firma: holeFirma(db, firmaId),
		kleinunternehmer: istKleinunternehmerAm(db, firmaId, r.rechnungsdatum),
		vereinbarungen: aktiveVereinbarungen(db, firmaId, r.leistungBis ?? r.rechnungsdatum)
	};
};

const datumOderNull = (v: FormDataEntryValue | null) => {
	const s = String(v ?? '').trim();
	return s === '' ? null : s;
};

export const actions = {
	speichern: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const fehler: string[] = [];
		const rechnungsdatum = String(f.get('rechnungsdatum') ?? '');
		const leistungVon = datumOderNull(f.get('leistungVon'));
		const leistungBis = datumOderNull(f.get('leistungBis'));
		if (!istIsoDatum(rechnungsdatum)) fehler.push('Rechnungsdatum ist ungültig.');
		if (leistungVon && !istIsoDatum(leistungVon)) fehler.push('Leistungsdatum „von“ ist ungültig.');
		if (leistungBis && !istIsoDatum(leistungBis)) fehler.push('Leistungsdatum „bis“ ist ungültig.');
		if (leistungBis && !leistungVon)
			fehler.push('Bitte auch den Beginn des Leistungszeitraums angeben.');
		if (leistungVon && leistungBis && leistungBis < leistungVon)
			fehler.push('Leistungszeitraum: „bis“ liegt vor „von“.');
		let eingaben: PositionEingabe[] = [];
		try {
			eingaben = JSON.parse(String(f.get('positionen') ?? '[]'));
		} catch {
			fehler.push('Positionen konnten nicht gelesen werden.');
		}
		const ku = istIsoDatum(rechnungsdatum)
			? istKleinunternehmerAm(db, firmaId, rechnungsdatum)
			: true;
		const p = parsePositionen(eingaben, ku);
		fehler.push(...Object.values(p.fehler));
		if (fehler.length) return fail(400, { fehler });
		try {
			speichereEntwurf(db, firmaId, Number(params.id), {
				kundeId: Number(f.get('kundeId')) || null,
				rechnungsdatum,
				leistungVon,
				leistungBis: leistungBis === leistungVon ? null : leistungBis,
				zahlungsbedingungId: Number(f.get('zahlungsbedingungId')) || null,
				titel: String(f.get('titel') ?? '').trim(),
				einleitung: String(f.get('einleitung') ?? '').trim(),
				schlusstext: String(f.get('schlusstext') ?? '').trim(),
				positionen: p.positionen,
				eRechnung: f.has('eRechnungSchalter') ? f.get('eRechnung') === 'on' : undefined
			});
		} catch (e) {
			if (e instanceof NichtBearbeitbarFehler) redirect(303, `/rechnungen/${params.id}`);
			return fail(400, { fehler: [(e as Error).message] });
		}
		if (f.get('danach') === 'ansicht') redirect(303, `/rechnungen/${params.id}`);
		return { gespeichert: true };
	}
} satisfies Actions;
