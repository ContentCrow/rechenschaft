import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { pruefeDruckToken } from '#lib/server/pdf.js';
import { notfallblattInhalt } from '#lib/server/notfallblatt.js';
import { holeFirma } from '#lib/server/firma.js';
import type { PageServerLoad } from './$types';

/** Druckansicht des Notfallblatts – nur mit kurzlebigem Token (Chromium ruft sie ohne Sitzung auf) */
export const load: PageServerLoad = ({ url }) => {
	const firmaId = pruefeDruckToken(url.searchParams.get('t'), 0, 'notfallblatt');
	if (!firmaId) error(404, 'Nicht gefunden');
	return { blatt: notfallblattInhalt(db), firma: holeFirma(db, firmaId)?.name ?? '' };
};
