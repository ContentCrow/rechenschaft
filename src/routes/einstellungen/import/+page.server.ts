import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { importiereKunden, leseExcel, vorhandeneKundennummern } from '#lib/server/import.js';
import { parseInvoizKunden } from '#lib/domain/import/invoizKunden.js';
import type { KundenWerte } from '#lib/domain/kunde.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { analysiere, importiere, importOrdner } from '#lib/server/importRechnungen.js';
import { analysiereEuerImport, importiereEuer } from '#lib/server/importEuer.js';
import { analysiereVollImport, importiereVoll } from '#lib/server/vollexport.js';
import { analysiereTeilImport, importiereTeil } from '#lib/server/teilimport.js';
import { beendeImportSitzung, sitzungsZip } from '#lib/server/importSitzung.js';
import { analysiereWord, importiereWord, type WordEintrag } from '#lib/server/wordImport.js';
import { istIsoDatum, heuteIso } from '#lib/domain/datum.js';
import type { Actions } from './$types';

const MAX_BYTES = 2 * 1024 * 1024;

export const actions = {
	vorschau: async ({ request, locals }) => {
		const datei = (await request.formData()).get('datei');
		if (!(datei instanceof File) || datei.size === 0)
			return fail(400, { fehler: 'Bitte eine .xlsx-Datei auswählen.' });
		if (datei.size > MAX_BYTES) return fail(400, { fehler: 'Datei ist zu groß (max. 2 MB).' });
		if (!/\.xlsx$/i.test(datei.name))
			return fail(400, { fehler: 'Nur .xlsx-Dateien (Excel) werden unterstützt.' });
		try {
			const tabelle = await leseExcel(Buffer.from(await datei.arrayBuffer()));
			const { zeilen, unbekannteSpalten } = parseInvoizKunden(tabelle);
			const vorhanden = vorhandeneKundennummern(db, locals.nutzer!.firmaId);
			return {
				dateiname: datei.name,
				unbekannteSpalten,
				zeilen: zeilen.map((z) => ({ ...z, vorhanden: vorhanden.has(z.werte.nummer) }))
			};
		} catch (e) {
			return fail(400, { fehler: `Datei konnte nicht gelesen werden: ${(e as Error).message}` });
		}
	},
	importieren: async ({ request, locals }) => {
		const json = String((await request.formData()).get('daten') ?? '[]');
		let liste: KundenWerte[];
		try {
			liste = JSON.parse(json);
			if (!Array.isArray(liste)) throw new Error();
		} catch {
			return fail(400, { fehler: 'Ungültige Importdaten.' });
		}
		try {
			const r = importiereKunden(db, locals.nutzer!.firmaId, liste);
			return { ergebnis: r };
		} catch (e) {
			return fail(400, { fehler: (e as Error).message });
		}
	},
	rechnungenVorschau: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			const a = await analysiere(
				db,
				locals.nutzer!.firmaId,
				importOrdner(DATEN_VERZEICHNIS, sitzung)
			);
			return { rechnungsVorschau: { sitzung, ...a } };
		} catch (e) {
			return fail(400, {
				rechnungsFehler: `Import konnte nicht gelesen werden: ${(e as Error).message}`
			});
		}
	},
	rechnungenImportieren: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			const r = await importiere(
				db,
				locals.nutzer!.firmaId,
				DATEN_VERZEICHNIS,
				importOrdner(DATEN_VERZEICHNIS, sitzung),
				locals.nutzer!.id
			);
			return { rechnungsErgebnis: r };
		} catch (e) {
			return fail(400, {
				rechnungsFehler: `Import fehlgeschlagen, es wurde nichts gespeichert: ${(e as Error).message}`
			});
		}
	},
	euerVorschau: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			const a = await analysiereEuerImport(
				db,
				locals.nutzer!.firmaId,
				importOrdner(DATEN_VERZEICHNIS, sitzung)
			);
			return { euerVorschau: { sitzung, ...a } };
		} catch (e) {
			return fail(400, {
				euerFehler: `Import konnte nicht gelesen werden: ${(e as Error).message}`
			});
		}
	},
	euerImportieren: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			const r = await importiereEuer(
				db,
				locals.nutzer!.firmaId,
				DATEN_VERZEICHNIS,
				importOrdner(DATEN_VERZEICHNIS, sitzung),
				locals.nutzer!.id
			);
			return { euerErgebnis: r };
		} catch (e) {
			return fail(400, {
				euerFehler: `Import fehlgeschlagen, es wurde nichts gespeichert: ${(e as Error).message}`
			});
		}
	},
	wordVorschau: async ({ request, locals }) => {
		const datei = (await request.formData()).get('datei');
		if (!(datei instanceof File) || datei.size === 0)
			return fail(400, { wordFehler: 'Bitte eine .docx-Datei auswählen.' });
		if (datei.size > 20 * 1024 * 1024) return fail(400, { wordFehler: 'Datei größer als 20 MB.' });
		const inhalt = Buffer.from(await datei.arrayBuffer());
		if (!/\.docx$/i.test(datei.name) || inhalt[0] !== 0x50 || inhalt[1] !== 0x4b)
			return fail(400, {
				wordFehler:
					'Nur Word-Dateien im Format .docx (ältere .doc bitte in Word als .docx speichern).'
			});
		try {
			return {
				wordVorschau: {
					dateiname: datei.name,
					...analysiereWord(db, locals.nutzer!.firmaId, inhalt)
				}
			};
		} catch (e) {
			return fail(400, {
				wordFehler: `Datei konnte nicht gelesen werden: ${(e as Error).message}`
			});
		}
	},
	wordImportieren: async ({ request, locals }) => {
		const f = await request.formData();
		let eintraege: WordEintrag[];
		try {
			eintraege = JSON.parse(String(f.get('eintraege') ?? '[]'));
			if (!Array.isArray(eintraege)) throw new Error();
		} catch {
			return fail(400, { wordFehler: 'Ungültige Daten.' });
		}
		const sd = String(f.get('standardDatum') ?? '');
		return {
			wordErgebnis: importiereWord(
				db,
				locals.nutzer!.firmaId,
				eintraege,
				istIsoDatum(sd) ? sd : heuteIso()
			)
		};
	},
	teilVorschau: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			return {
				teilVorschau: {
					sitzung,
					...analysiereTeilImport(db, locals.nutzer!.firmaId, exportZip(sitzung))
				}
			};
		} catch (e) {
			return fail(400, { teilFehler: (e as Error).message });
		}
	},
	teilImportieren: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			return {
				teilErgebnis: importiereTeil(
					db,
					locals.nutzer!.firmaId,
					DATEN_VERZEICHNIS,
					exportZip(sitzung),
					locals.nutzer!.id
				)
			};
		} catch (e) {
			return fail(400, {
				teilFehler: `Import fehlgeschlagen, es wurde nichts gespeichert: ${(e as Error).message}`
			});
		} finally {
			beendeImportSitzung(DATEN_VERZEICHNIS, sitzung);
		}
	},
	vollVorschau: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			return {
				vollVorschau: {
					sitzung,
					...analysiereVollImport(db, locals.nutzer!.firmaId, exportZip(sitzung))
				}
			};
		} catch (e) {
			return fail(400, { vollFehler: (e as Error).message });
		}
	},
	vollImportieren: async ({ request, locals }) => {
		const sitzung = String((await request.formData()).get('sitzung') ?? '');
		try {
			const r = importiereVoll(
				db,
				locals.nutzer!.firmaId,
				DATEN_VERZEICHNIS,
				exportZip(sitzung),
				locals.nutzer!.id
			);
			return { vollErgebnis: r };
		} catch (e) {
			return fail(400, {
				vollFehler: `Import fehlgeschlagen, es wurde nichts gespeichert: ${(e as Error).message}`
			});
		} finally {
			beendeImportSitzung(DATEN_VERZEICHNIS, sitzung);
		}
	}
} satisfies Actions;

const exportZip = (sitzung: string) => sitzungsZip(DATEN_VERZEICHNIS, sitzung);
