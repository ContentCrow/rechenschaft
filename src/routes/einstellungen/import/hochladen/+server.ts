import { error, json } from '@sveltejs/kit';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { schreibeImportTeil } from '#lib/server/importDatei.js';
import { join } from 'node:path';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { importOrdner, raeumeImportOrdnerAuf } from '#lib/server/importRechnungen.js';
import { belegMime } from '#lib/server/belege.js';
import type { RequestHandler } from './$types';

const MAX = 20 * 1024 * 1024;
const MAX_ZIP = 2 * 1024 * 1024 * 1024;

/**
 * Nimmt eine einzelne Datei (PDF, JPG, PNG oder XLSX) für eine Import-Sitzung entgegen.
 * Einzeln statt alles auf einmal: robust bei vielen Dateien und mit Fortschrittsanzeige.
 */
export const POST: RequestHandler = async ({ request, url }) => {
	const sitzung = url.searchParams.get('sitzung') ?? '';
	const name = (url.searchParams.get('name') ?? '').replace(/[^\w.\- ]+/g, '_').slice(0, 120);
	if (!/\.(pdf|xlsx|jpe?g|png|zip)$/i.test(name))
		error(400, 'Nur .pdf, .jpg, .png, .xlsx und .zip');
	// Große Dateien (Vollexport) kommen in Teilen; Teil 0 legt an, weitere hängen an.
	const teil = Number(url.searchParams.get('teil') ?? 0);
	if (!Number.isInteger(teil) || teil < 0) error(400, 'Ungültiger Teil');
	let ordner: string;
	try {
		ordner = importOrdner(DATEN_VERZEICHNIS, sitzung);
	} catch {
		error(400, 'Ungültige Sitzung');
	}
	const inhalt = Buffer.from(await request.arrayBuffer());
	if (inhalt.length === 0 || inhalt.length > MAX) error(400, 'Datei leer oder größer als 20 MB');
	const istZip = inhalt[0] === 0x50 && inhalt[1] === 0x4b;
	const mime = belegMime(inhalt);
	if (teil > 0) {
		if (!/\.zip$/i.test(name)) error(400, 'Nur ZIP-Dateien können in Teilen hochgeladen werden');
		const ziel = join(ordner, name);
		if (!existsSync(ziel)) error(400, 'Erster Teil fehlt');
		if (statSync(ziel).size + inhalt.length > MAX_ZIP) error(400, 'Export größer als 2 GB');
		schreibeImportTeil(ziel, inhalt, false);
		return json({ ok: true });
	}
	const passt = /\.(xlsx|zip)$/i.test(name)
		? istZip
		: /\.pdf$/i.test(name)
			? mime === 'application/pdf'
			: /\.png$/i.test(name)
				? mime === 'image/png'
				: mime === 'image/jpeg';
	if (!passt) error(400, 'Dateiinhalt passt nicht zur Endung');
	raeumeImportOrdnerAuf(DATEN_VERZEICHNIS);
	mkdirSync(ordner, { recursive: true });
	// Verschlüsselt ablegen – im Klartext gehören Geschäftsdaten nicht auf die Platte
	schreibeImportTeil(join(ordner, name), inhalt, true);
	return json({ ok: true });
};
