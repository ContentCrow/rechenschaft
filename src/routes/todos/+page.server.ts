import { db } from '#lib/server/db/index.js';
import { listeKunden } from '#lib/server/kunden.js';
import { erzeugeAbrechnungsTodos, listeTodos } from '#lib/server/notizen.js';
import { notizAktionen } from '#lib/server/notizAktionen.js';
import { kontingentStaende } from '#lib/server/zeiten.js';
import { kundenName } from '#lib/domain/kunde.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	erzeugeAbrechnungsTodos(db, firmaId);
	const kundeId = Number(url.searchParams.get('kunde')) || null;
	const ansicht = url.searchParams.get('ansicht') === 'verlauf' ? 'verlauf' : 'kanban';
	return {
		kundeId,
		ansicht,
		// Kanban: erledigte der letzten 30 Tage; Verlauf: alle
		todos: listeTodos(db, firmaId, {
			kundeId,
			erledigteTage: ansicht === 'verlauf' ? null : 30
		}),
		/** Zeitkontingent je Kunde (aktueller Abrechnungszeitraum) für die Karten. */
		kontingente: Object.fromEntries(
			[...kontingentStaende(db, firmaId).values()]
				.filter((s) => s.kontingent !== null)
				.map((s) => [s.kundeId, s])
		),
		kunden: listeKunden(db, firmaId).map((k) => ({
			id: k.id,
			name: kundenName(k),
			nummer: k.nummer
		}))
	};
};

export const actions = notizAktionen() satisfies Actions;
