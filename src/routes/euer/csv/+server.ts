import { db } from '#lib/server/db/index.js';
import { euerCsv } from '#lib/server/euerCsv.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, url }) => {
	const jahr = Number(url.searchParams.get('jahr')) || new Date().getFullYear() - 1;
	return new Response(euerCsv(db, locals.nutzer!.firmaId, jahr), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="EUER_${jahr}.csv"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
