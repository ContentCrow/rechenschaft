import { db } from '#lib/server/db/index.js';
import { listeKunden } from '#lib/server/kunden.js';
import { kontingentStaende, listeZeiten, monatsUebersicht } from '#lib/server/zeiten.js';
import { notizAktionen } from '#lib/server/notizAktionen.js';
import { kundenName } from '#lib/domain/kunde.js';
import { zeiten } from '#lib/server/db/schema.js';
import { eq, sql } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const kundeId = Number(url.searchParams.get('kunde')) || null;
	const aktuell = new Date().getFullYear();
	const jahr = Number(url.searchParams.get('jahr')) || aktuell;
	const jahre = db
		.select({ j: sql<string>`distinct substr(${zeiten.datum}, 1, 4)` })
		.from(zeiten)
		.where(eq(zeiten.firmaId, firmaId))
		.all()
		.map((x) => Number(x.j));
	const kunden = listeKunden(db, firmaId).map((k) => ({
		id: k.id,
		name: kundenName(k),
		nummer: k.nummer
	}));
	const namen = new Map(kunden.map((k) => [k.id, k.name]));
	return {
		kundeId,
		jahr,
		jahre: [...new Set([...jahre, aktuell, jahr])].sort((a, b) => b - a),
		kunden,
		zeiten: listeZeiten(db, firmaId, { kundeId, von: `${jahr}-01-01`, bis: `${jahr}-12-31` }),
		uebersicht: monatsUebersicht(db, firmaId, jahr, kundeId),
		kontingente: [...kontingentStaende(db, firmaId).values()]
			.filter((s) => !kundeId || s.kundeId === kundeId)
			.map((s) => ({ ...s, kundeName: namen.get(s.kundeId) ?? '' }))
			.sort((a, b) => a.kundeName.localeCompare(b.kundeName, 'de'))
	};
};

export const actions = notizAktionen() satisfies Actions;
