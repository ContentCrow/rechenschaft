import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { euerXlsx } from '#lib/server/euerXlsx.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, url }) => {
	const jahr = Number(url.searchParams.get('jahr'));
	if (!Number.isInteger(jahr) || jahr < 2000 || jahr > 2100) error(400, 'Ungültiges Jahr');
	const datei = euerXlsx(db, locals.nutzer!.firmaId, jahr);
	return new Response(new Uint8Array(datei), {
		headers: {
			'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			'Content-Disposition': `attachment; filename="EUER_${jahr}.xlsx"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
