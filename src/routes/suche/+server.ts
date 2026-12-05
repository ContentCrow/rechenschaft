import { json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { firmen } from '#lib/server/db/schema.js';
import { globaleSuche, type Treffer } from '#lib/server/suche.js';
import { aktiveModule, type Modul } from '#lib/domain/module.js';
import type { RequestHandler } from './$types';

/** Treffergruppen, die zu einer abschaltbaren Funktion gehören. */
const MODUL_VON: Partial<Record<Treffer['typ'], Modul>> = {
	angebot: 'angebote',
	artikel: 'artikel',
	anlage: 'anlagen',
	finanzierung: 'finanzierungen',
	notiz: 'notizen',
	todo: 'todos'
};

/** Globale Suche für den Such-Dialog im Menü (nur angemeldet, siehe hooks). */
export const GET: RequestHandler = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const module = aktiveModule(
		db.select({ m: firmen.deaktivierteModule }).from(firmen).where(eq(firmen.id, firmaId)).get()?.m
	);
	const gruppen = globaleSuche(db, firmaId, (url.searchParams.get('q') ?? '').slice(0, 100)).filter(
		(g) => !MODUL_VON[g.typ] || module[MODUL_VON[g.typ]!]
	);
	return json(gruppen, { headers: { 'Cache-Control': 'private, no-store' } });
};
