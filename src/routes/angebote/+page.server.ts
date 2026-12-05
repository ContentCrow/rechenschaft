import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { erstelleAngebot, listeAngebote } from '#lib/server/angebote.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	angebote: listeAngebote(db, locals.nutzer!.firmaId)
});

export const actions = {
	neu: async ({ locals, request }) => {
		const kundeId = Number((await request.formData()).get('kundeId')) || null;
		const a = erstelleAngebot(db, locals.nutzer!.firmaId, kundeId);
		redirect(303, `/angebote/${a.id}/bearbeiten`);
	}
} satisfies Actions;
