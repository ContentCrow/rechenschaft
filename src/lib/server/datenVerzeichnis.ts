import { dirname, resolve } from 'node:path';
import { DATABASE_URL } from '$app/env/private';

/** Dateien (PDFs, Belege, Logo) liegen neben der Datenbank – ein Ordner für Backups. */
export const DATEN_VERZEICHNIS = resolve(dirname(DATABASE_URL));
