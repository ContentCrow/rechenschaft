import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { nummernkreise } from '#lib/server/db/schema.js';
import { anzahlAbgeschlosseneRechnungen, nummernkreiseListe } from '#lib/server/einstellungen.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const firmaId = locals.nutzer!.firmaId;
	return {
		kreise: nummernkreiseListe(db, firmaId),
		rechnungenVorhanden: anzahlAbgeschlosseneRechnungen(db, firmaId) > 0
	};
};

const FORMATE = ['keins', 'JJJJ', 'JJJJMM', 'JJ'] as const;

export const actions = {
	default: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const typ = String(f.get('dokumenttyp')) as
			'rechnung' | 'kunde' | 'artikel' | 'ausgabe' | 'angebot';
		const k = db
			.select()
			.from(nummernkreise)
			.where(and(eq(nummernkreise.firmaId, firmaId), eq(nummernkreise.dokumenttyp, typ)))
			.get();
		if (!k) return fail(400, { typ, fehler: 'Unbekannter Nummernkreis.' });
		const naechsteNr = Number(f.get('naechsteNr'));
		const stellen = Number(f.get('stellen'));
		const datumsformat = String(f.get('datumsformat')) as (typeof FORMATE)[number];
		if (!Number.isInteger(naechsteNr) || naechsteNr < 1)
			return fail(400, { typ, fehler: 'Nächste Nummer muss eine positive ganze Zahl sein.' });
		if (!Number.isInteger(stellen) || stellen < 1 || stellen > 10)
			return fail(400, { typ, fehler: 'Stellen zwischen 1 und 10.' });
		if (!FORMATE.includes(datumsformat))
			return fail(400, { typ, fehler: 'Ungültiges Datumsformat.' });
		const jaehrlichZuruecksetzen = f.get('jaehrlichZuruecksetzen') === 'on';
		if (jaehrlichZuruecksetzen && datumsformat === 'keins')
			return fail(400, {
				typ,
				fehler:
					'Jährlich neu zählen geht nur mit dem Jahr in der Nummer – sonst wiederholen sich die Nummern im nächsten Jahr. Bitte ein Datumsformat wählen.'
			});
		if (
			typ === 'rechnung' &&
			naechsteNr < k.naechsteNr &&
			anzahlAbgeschlosseneRechnungen(db, firmaId) > 0
		) {
			return fail(400, {
				typ,
				fehler: `Die nächste Rechnungsnummer darf nicht unter ${k.naechsteNr} sinken – sonst drohen doppelte Nummern.`
			});
		}
		db.update(nummernkreise)
			.set({
				praefix: String(f.get('praefix') ?? '').trim(),
				trenner: String(f.get('trenner') ?? ''),
				suffix: String(f.get('suffix') ?? '').trim(),
				datumsformat,
				stellen,
				naechsteNr,
				jaehrlichZuruecksetzen
			})
			.where(eq(nummernkreise.id, k.id))
			.run();
		return { typ, gespeichert: true };
	}
} satisfies Actions;
