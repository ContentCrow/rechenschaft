import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { anonymerText, GRENZEN } from '#lib/server/rueckmeldung.js';
import type { RequestHandler } from './$types';

/** Der eigene Text so, wie er gesendet würde (nach dem Filter) – bleibt auf diesem Rechner */
export const POST: RequestHandler = async ({ request, locals }) => {
	const d = (await request.json().catch(() => null)) as {
		text?: unknown;
		kontext?: unknown;
	} | null;
	const wert = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
	return json(
		anonymerText(db, locals.nutzer!.firmaId, {
			text: wert(d?.text, GRENZEN.text),
			kontext: wert(d?.kontext, GRENZEN.kontext)
		})
	);
};
