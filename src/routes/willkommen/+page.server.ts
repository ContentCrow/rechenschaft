import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { analysiereVollImport, importiereVoll, istLeer } from '#lib/server/vollexport.js';
import { beendeImportSitzung, sitzungsZip } from '#lib/server/importSitzung.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { pruefeQuellordner, uebernehmeOrdner } from '#lib/server/uebernahme.js';
import { fuelleMitBeispieldaten } from '#lib/server/demodaten.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	// Nur für eine frische, leere Instanz sinnvoll
	if (!istLeer(db, locals.nutzer!.firmaId)) redirect(303, '/');
	return {};
};

const ordnerAus = async (request: Request) => {
	const f = await request.formData();
	return { pfad: String(f.get('pfad') ?? ''), firma: Number(f.get('firma')) || undefined };
};

export const actions = {
	/** Zum Ausprobieren: die leere Firma mit erfundenen Beispieldaten füllen */
	beispieldaten: async ({ locals }) => {
		if (!istLeer(db, locals.nutzer!.firmaId)) redirect(303, '/');
		await fuelleMitBeispieldaten(db, DATEN_VERZEICHNIS, locals.nutzer!.firmaId, locals.nutzer!.id);
		redirect(303, '/');
	},
	/** Desktop: bisherigen Datenordner (Server-Version) prüfen – nur lesend */
	ordnerPruefen: async ({ request }) => {
		const { pfad } = await ordnerAus(request);
		if (!pfad) return fail(400, { ordnerFehler: 'Bitte einen Ordner wählen.' });
		return { ordner: { pfad, ...pruefeQuellordner(DATEN_VERZEICHNIS, pfad) } };
	},
	/** Desktop: übernehmen – alles oder nichts, die Quelle bleibt unverändert */
	ordnerUebernehmen: async ({ request, locals }) => {
		const { pfad, firma } = await ordnerAus(request);
		try {
			uebernehmeOrdner(db, DATEN_VERZEICHNIS, locals.nutzer!.firmaId, pfad, locals.nutzer!.id, {
				quellFirmaId: firma
			});
		} catch (e) {
			return fail(400, {
				ordner: { pfad, ...pruefeQuellordner(DATEN_VERZEICHNIS, pfad) },
				ordnerFehler: `Übernahme abgebrochen, es wurde nichts gespeichert: ${(e as Error).message}`
			});
		}
		redirect(303, '/?importiert=1');
	},
	vollVorschau: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			return {
				vollVorschau: {
					sitzung,
					...analysiereVollImport(
						db,
						locals.nutzer!.firmaId,
						sitzungsZip(DATEN_VERZEICHNIS, sitzung)
					)
				}
			};
		} catch (e) {
			return fail(400, { vollFehler: (e as Error).message });
		}
	},
	vollImportieren: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			importiereVoll(
				db,
				locals.nutzer!.firmaId,
				DATEN_VERZEICHNIS,
				sitzungsZip(DATEN_VERZEICHNIS, sitzung),
				locals.nutzer!.id
			);
		} catch (e) {
			return fail(400, {
				vollFehler: `Import fehlgeschlagen, es wurde nichts gespeichert: ${(e as Error).message}`
			});
		} finally {
			beendeImportSitzung(DATEN_VERZEICHNIS, sitzung);
		}
		redirect(303, '/?importiert=1');
	}
} satisfies Actions;
