import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { firmen } from '#lib/server/db/schema.js';
import { MODULE, type Modul } from '#lib/domain/module.js';
import { TABELLEN, type Tabelle } from '#lib/domain/tabellen.js';
import type { Actions } from './$types';

export const actions = {
	speichern: async ({ request, locals }) => {
		const f = await request.formData();
		const aus = (Object.keys(MODULE) as Modul[]).filter((m) => f.get(m) !== 'on');
		db.update(firmen)
			.set({ deaktivierteModule: aus })
			.where(eq(firmen.id, locals.nutzer!.firmaId))
			.run();
		return { gespeichert: true };
	},
	spalten: async ({ request, locals }) => {
		const f = await request.formData();
		// angehakt = sichtbar; gespeichert werden die ausgeblendeten
		const aus = Object.fromEntries(
			(Object.keys(TABELLEN) as Tabelle[]).map((t) => [
				t,
				TABELLEN[t].spalten.filter((s) => f.get(`${t}.${s.key}`) !== 'on').map((s) => s.key)
			])
		);
		db.update(firmen)
			.set({ tabellenSpalten: aus })
			.where(eq(firmen.id, locals.nutzer!.firmaId))
			.run();
		return { spaltenGespeichert: true };
	}
} satisfies Actions;
