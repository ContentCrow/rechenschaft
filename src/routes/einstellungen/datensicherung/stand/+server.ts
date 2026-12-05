import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { sicherungLaeuft, sicherungsAmpel } from '#lib/server/sicherung.js';
import type { RequestHandler } from './$types';

/** Stand für die Seite, solange eine Sicherung läuft */
export const GET: RequestHandler = () =>
	json({ laeuft: sicherungLaeuft(), ampel: sicherungsAmpel(db) });
