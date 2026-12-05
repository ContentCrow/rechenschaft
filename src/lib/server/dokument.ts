import type { DB } from './db/oeffnen';
import { alsDataUrl, leseDatei } from './dateien';
import { DATEN_VERZEICHNIS } from './datenVerzeichnis';
import { dokumentEingabe, type Rechnung } from './rechnungen';
import { baueDokument, type DokumentEingabe } from '#lib/domain/rechnung.js';
import { angebotDokumentEingabe, type Angebot } from './angebote';

/** Fertige Darstellungsdaten inkl. Logo (als data-URL, damit Bildschirm und PDF ohne Anmeldung funktionieren). */
export function ladeDokument(db: DB, r: Rechnung) {
	return mitLogo(db, dokumentEingabe(db, r));
}

export function ladeAngebotDokument(db: DB, a: Angebot) {
	return mitLogo(db, angebotDokumentEingabe(db, a));
}

function mitLogo(db: DB, eingabe: DokumentEingabe) {
	eingabe.logoUrl = bildUrl(db, eingabe.vorlage.kopf.logoDateiId);
	eingabe.unterschriftUrl = bildUrl(db, eingabe.vorlage.unterschriftDateiId ?? null);
	return baueDokument(eingabe);
}

/** Bild als data-URL (damit Bildschirm und PDF ohne Anmeldung funktionieren). */
function bildUrl(db: DB, id: number | null) {
	if (!id) return null;
	try {
		const { datei, inhalt } = leseDatei(db, DATEN_VERZEICHNIS, id);
		return alsDataUrl(datei.mime, inhalt);
	} catch {
		return null;
	}
}
