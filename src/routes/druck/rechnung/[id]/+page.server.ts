import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { pruefeDruckToken } from '#lib/server/pdf.js';
import { holeRechnung } from '#lib/server/rechnungen.js';
import { ladeDokument } from '#lib/server/dokument.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const id = Number(params.id);
	const firmaId = pruefeDruckToken(url.searchParams.get('t'), id);
	if (!firmaId) error(404, 'Nicht gefunden');
	const r = holeRechnung(db, firmaId, id);
	if (!r) error(404, 'Nicht gefunden');
	const seiten = Number(url.searchParams.get('ueberlagerung')) || 0;
	return { dok: ladeDokument(db, r), ueberlagerung: seiten > 1 ? Math.min(seiten, 200) : 0 };
};
