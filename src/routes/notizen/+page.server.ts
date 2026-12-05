import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { holeKunde, listeKunden } from '#lib/server/kunden.js';
import {
	aktiveVereinbarungen,
	listeTodos,
	notizenListe,
	vereinbarungenZu
} from '#lib/server/notizen.js';
import { notizAktionen } from '#lib/server/notizAktionen.js';
import { kundenName } from '#lib/domain/kunde.js';
import { heuteIso } from '#lib/domain/datum.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const kundeId = Number(url.searchParams.get('kunde')) || null;
	const kunde = kundeId ? holeKunde(db, firmaId, kundeId) : null;
	if (kundeId && !kunde) error(404, 'Kunde nicht gefunden');
	const kunden = listeKunden(db, firmaId).map((k) => ({
		id: k.id,
		name: kundenName(k),
		nummer: k.nummer
	}));
	return {
		kundeId,
		kundeName: kunde ? kundenName(kunde) : null,
		kunden,
		notizen: notizenListe(db, firmaId, {
			kundeId,
			neuesteZuerst: url.searchParams.get('reihenfolge') !== 'alt'
		}),
		// mit Kunde: alle Vereinbarungen zum Bearbeiten; ohne: Überblick der gültigen
		vereinbarungen: kunde ? vereinbarungenZu(db, firmaId, kunde.id) : [],
		gueltigeVereinbarungen: kunde ? [] : aktiveVereinbarungen(db, firmaId, heuteIso()),
		kontakte: kunden.filter((k) => k.id !== kundeId),
		// zum Verknüpfen beim Bearbeiten einer Notiz
		todos: listeTodos(db, firmaId, { kundeId, erledigteTage: null })
	};
};

export const actions = notizAktionen() satisfies Actions;
