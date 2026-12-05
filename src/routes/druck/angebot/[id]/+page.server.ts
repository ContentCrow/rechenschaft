import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { pruefeDruckToken } from '#lib/server/pdf.js';
import { holeAngebot } from '#lib/server/angebote.js';
import { ladeAngebotDokument } from '#lib/server/dokument.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const id = Number(params.id);
	const firmaId = pruefeDruckToken(url.searchParams.get('t'), id, 'angebot');
	if (!firmaId) error(404, 'Nicht gefunden');
	const a = holeAngebot(db, firmaId, id);
	if (!a) error(404, 'Nicht gefunden');
	const seiten = Number(url.searchParams.get('ueberlagerung')) || 0;
	return { dok: ladeAngebotDokument(db, a), ueberlagerung: seiten > 1 ? Math.min(seiten, 200) : 0 };
};
