import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { textbausteine, zahlungsbedingungen } from '#lib/server/db/schema.js';
import {
	textbausteineListe,
	verwendungZahlungsbedingung,
	zahlungsbedingungenAlle
} from '#lib/server/einstellungen.js';
import { holeFirma } from '#lib/server/firma.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const firmaId = locals.nutzer!.firmaId;
	return {
		texte: textbausteineListe(db, firmaId),
		bedingungen: zahlungsbedingungenAlle(db, firmaId).map((b) => ({
			...b,
			verwendet: verwendungZahlungsbedingung(db, b.id)
		})),
		firma: holeFirma(db, firmaId)
	};
};

const ARTEN = ['sofort', 'tage', 'vorkasse', 'keine'] as const;

export const actions = {
	text: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const id = Number(f.get('id'));
		db.update(textbausteine)
			.set({ text: String(f.get('text') ?? '').trim() })
			.where(and(eq(textbausteine.id, id), eq(textbausteine.firmaId, firmaId)))
			.run();
		return { bereich: 'text', id, gespeichert: true };
	},
	bedingung: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const id = Number(f.get('id'));
		const name = String(f.get('name') ?? '').trim();
		const art = String(f.get('art')) as (typeof ARTEN)[number];
		const tage = Number(f.get('tage') || 0);
		if (!name) return fail(400, { bereich: 'bedingung', id, fehler: 'Bitte einen Namen angeben.' });
		if (!ARTEN.includes(art))
			return fail(400, { bereich: 'bedingung', id, fehler: 'Ungültige Art.' });
		if (art === 'tage' && (!Number.isInteger(tage) || tage < 1 || tage > 365))
			return fail(400, {
				bereich: 'bedingung',
				id,
				fehler: 'Zahlungsziel zwischen 1 und 365 Tagen.'
			});
		const werte = {
			name,
			art,
			tage: art === 'tage' ? tage : 0,
			textVorlage: String(f.get('textVorlage') ?? '').trim()
		};
		db.transaction((tx) => {
			if (id > 0)
				tx.update(zahlungsbedingungen)
					.set(werte)
					.where(and(eq(zahlungsbedingungen.id, id), eq(zahlungsbedingungen.firmaId, firmaId)))
					.run();
			else
				tx.insert(zahlungsbedingungen)
					.values({ ...werte, firmaId })
					.run();
		});
		return { bereich: 'bedingung', id, gespeichert: true };
	},
	standard: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const id = Number((await request.formData()).get('id'));
		db.transaction((tx) => {
			tx.update(zahlungsbedingungen)
				.set({ istStandard: false })
				.where(eq(zahlungsbedingungen.firmaId, firmaId))
				.run();
			tx.update(zahlungsbedingungen)
				.set({ istStandard: true })
				.where(and(eq(zahlungsbedingungen.id, id), eq(zahlungsbedingungen.firmaId, firmaId)))
				.run();
		});
	},
	loeschen: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const id = Number((await request.formData()).get('id'));
		const b = db
			.select()
			.from(zahlungsbedingungen)
			.where(and(eq(zahlungsbedingungen.id, id), eq(zahlungsbedingungen.firmaId, firmaId)))
			.get();
		if (!b) return fail(404, { bereich: 'liste', id, fehler: 'Nicht gefunden.' });
		if (b.istStandard)
			return fail(400, {
				bereich: 'liste',
				fehler: 'Die Standard-Zahlungsbedingung kann nicht gelöscht werden.'
			});
		if (verwendungZahlungsbedingung(db, id) > 0)
			return fail(400, {
				bereich: 'liste',
				fehler: `„${b.name}“ wird verwendet und kann nicht gelöscht werden.`
			});
		db.delete(zahlungsbedingungen).where(eq(zahlungsbedingungen.id, id)).run();
	}
} satisfies Actions;
