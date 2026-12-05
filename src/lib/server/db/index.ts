import { DATABASE_URL } from '$app/env/private';
import { MIGRATIONEN, oeffneDatenbank } from './oeffnen';

// DATABASE_URL hat in src/env.ts einen Standardwert (data/rechenschaft.db).
// Die Desktop-Hülle hinterlegt den Datenbankschlüssel vor dem Start im Hauptprozess (nicht als
// Umgebungsvariable, die an Kindprozesse vererbt würde).
const schluessel = (globalThis as { __rechenschaftDbSchluessel?: string })
	.__rechenschaftDbSchluessel;
export const db = oeffneDatenbank(DATABASE_URL, MIGRATIONEN, { schluessel });
export type { DB } from './oeffnen';
