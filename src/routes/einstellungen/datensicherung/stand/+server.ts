import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { sicherungLaeuft, sicherungsAmpel } from '#lib/server/sicherung.js';
import { laufendeProben } from '#lib/server/wiederherstellung.js';
import type { RequestHandler } from './$types';

/** Stand für die Seite, solange eine Sicherung oder Probe läuft */
export const GET: RequestHandler = () =>
	json({ laeuft: sicherungLaeuft(), proben: laufendeProben(), ampel: sicherungsAmpel(db) });
