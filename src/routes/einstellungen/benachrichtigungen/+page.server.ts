import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	erzeuge,
	leseEinstellungen,
	pruefeUndSende,
	speichereEinstellungen,
	stelleZu,
	WIEDERHOLUNGEN,
	type Wiederholung
} from '#lib/server/benachrichtigungen.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	einstellungen: leseEinstellungen(db, locals.nutzer!.firmaId),
	wiederholungen: WIEDERHOLUNGEN
});

export const actions = {
	speichern: async ({ request, locals }) => {
		const f = await request.formData();
		const wiederholung = String(f.get('wiederholung')) as Wiederholung;
		if (!(wiederholung in WIEDERHOLUNGEN)) return fail(400, { fehler: 'Ungültige Wiederholung.' });
		speichereEinstellungen(db, locals.nutzer!.firmaId, {
			aktiv: f.get('aktiv') === 'on',
			rechnungen: f.get('rechnungen') === 'on',
			todos: f.get('todos') === 'on',
			wiederholung
		});
		// gleich prüfen, damit neue Einstellungen sofort wirken
		await pruefeUndSende(db, locals.nutzer!.firmaId);
		return { gespeichert: true };
	},
	test: async ({ locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const [b] = erzeuge(db, firmaId, [
			{
				art: 'test',
				schluessel: `test:${Date.now()}`,
				titel: 'Testbenachrichtigung',
				text: 'So sehen Benachrichtigungen von Rechenschaft aus.',
				url: '/einstellungen/benachrichtigungen'
			}
		]);
		const r = await stelleZu([b]);
		return { test: true, gesendet: r.gesendet };
	}
} satisfies Actions;
