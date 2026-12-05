import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { importOrdner } from './importRechnungen';

/** Pfad der hochgeladenen ZIP-Datei einer Import-Sitzung. */
export function sitzungsZip(basis: string, sitzung: string) {
	const ordner = importOrdner(basis, sitzung);
	const zip = readdirSync(ordner).find((d) => /\.zip$/i.test(d));
	if (!zip) throw new Error('Keine ZIP-Datei hochgeladen.');
	return join(ordner, zip);
}

/**
 * Hochgeladene Dateien einer Sitzung sofort entfernen (Erfolg oder Fehler): Sie liegen im Klartext
 * und gehören nicht länger als nötig auf die Platte.
 */
export function beendeImportSitzung(basis: string, sitzung: string) {
	try {
		rmSync(importOrdner(basis, sitzung), { recursive: true, force: true });
	} catch {
		// ungültige Sitzungskennung: nichts zu löschen
	}
}
