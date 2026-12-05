import { defineEnvVars } from '@sveltejs/kit/env';

export const STANDARD_DATENBANK = 'data/rechenschaft.db';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: `Pfad zur SQLite-Datenbank. Standard: ${STANDARD_DATENBANK}`,
		schema: (wert) => (wert && wert.trim() !== '' ? wert.trim() : STANDARD_DATENBANK)
	}
});
