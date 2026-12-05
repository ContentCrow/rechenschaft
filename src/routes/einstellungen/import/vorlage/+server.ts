import { importVorlage } from '#lib/server/teilimport.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => {
	const zip = importVorlage();
	return new Response(new Uint8Array(zip), {
		headers: {
			'Content-Type': 'application/zip',
			'Content-Disposition': 'attachment; filename="Rechenschaft_Importvorlage.zip"',
			'Cache-Control': 'private, no-store'
		}
	});
};
