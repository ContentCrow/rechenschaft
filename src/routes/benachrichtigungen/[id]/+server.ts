import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { markiereGelesen } from '#lib/server/benachrichtigungen.js';
import type { RequestHandler } from './$types';

/** Klick auf eine Benachrichtigung (Glocke oder Push): als gelesen markieren und zum Eintrag. */
export const GET: RequestHandler = ({ locals, params }) => {
	const url = markiereGelesen(db, locals.nutzer!.firmaId, Number(params.id));
	// nur interne Ziele
	redirect(303, url && url.startsWith('/') && !url.startsWith('//') ? url : '/');
};
