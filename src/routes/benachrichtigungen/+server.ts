import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { alleGelesen } from '#lib/server/benachrichtigungen.js';
import type { RequestHandler } from './$types';

/** „Alle als gelesen markieren“ */
export const POST: RequestHandler = ({ locals }) => {
	alleGelesen(db, locals.nutzer!.firmaId);
	return json({ ok: true });
};
