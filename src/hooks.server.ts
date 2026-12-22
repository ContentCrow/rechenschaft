import { redirect } from '@sveltejs/kit';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { db } from '#lib/server/db/index.js';
import { istEingerichtet } from '#lib/server/einrichtung.js';
import { starteAufraeumen } from '#lib/server/aufraeumen.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { starteBenachrichtigungen } from '#lib/server/benachrichtigungen.js';
import { setzeAbschluesseFort } from '#lib/server/abschluss.js';
import { desktopNutzer } from '#lib/server/betrieb.js';
import { verschluesseleBestand } from '#lib/server/dateiKrypto.js';
import { raeumeExportResteAuf } from '#lib/server/exportStand.js';
import { raeumeUebernahmeReste } from '#lib/server/uebernahme.js';
import { raeumeImportOrdnerAuf } from '#lib/server/importRechnungen.js';
import {
	sichere,
	sicherungVorBeendenNoetig,
	starteSicherungsZeitplan
} from '#lib/server/sicherung.js';
import {
	brichProbenAb,
	fuehreFaelligeProbeDurch,
	raeumeSicherungsResteAuf
} from '#lib/server/wiederherstellung.js';
import { fehlertext, protokolliere, type Eintrag } from '#lib/server/protokoll.js';

// Fehler aus Hauptprozess, Oberfläche und Updater (desktop/main.mjs) ins Fehlerprotokoll
(globalThis as { __rechenschaftProtokolliere?: (e: Eintrag) => void }).__rechenschaftProtokolliere =
	(e) => protokolliere(db, e);

raeumeUebernahmeReste(DATEN_VERZEICHNIS);
raeumeExportResteAuf(DATEN_VERZEICHNIS);
// Hochgeladene Importdateien (Klartext) überleben keinen Neustart
raeumeImportOrdnerAuf(DATEN_VERZEICHNIS, 0);
// Arbeitsordner einer abgebrochenen Sicherung, Probe oder Wiederherstellung
raeumeSicherungsResteAuf(DATEN_VERZEICHNIS);
// Desktop: noch unverschlüsselte Dateien umstellen (ohne Datenschlüssel geschieht nichts)
const umgestellt = verschluesseleBestand(DATEN_VERZEICHNIS);
if (umgestellt) console.log(`${umgestellt} Dateien verschlüsselt`);
// Unterbrochene Abschlüsse nachziehen (fehlende E-Rechnungen), dann aufräumen
setzeAbschluesseFort(db, DATEN_VERZEICHNIS);
starteAufraeumen(db, DATEN_VERZEICHNIS);
starteBenachrichtigungen(db);
// Datensicherung (ADR 0003): täglich, verpasste Läufe nach dem Start; vor dem Beenden fragt die Hülle
const firmaDerApp = () => desktopNutzer(db)?.firmaId ?? null;
starteSicherungsZeitplan(db, DATEN_VERZEICHNIS, firmaDerApp, async () => {
	// Monatliche Wiederherstellungsprobe, wenn keine Sicherung ansteht
	await fuehreFaelligeProbeDurch(db, DATEN_VERZEICHNIS);
});
(
	globalThis as {
		__rechenschaftSicherungVorBeenden?: {
			noetig: () => boolean;
			starte: () => Promise<{ ziele: { name: string; ok: boolean; meldung: string }[] }>;
		};
	}
).__rechenschaftSicherungVorBeenden = {
	noetig: () => firmaDerApp() !== null && sicherungVorBeendenNoetig(db),
	starte: () => {
		// Eine Probe kann warten, die Sicherung vor dem Beenden nicht
		brichProbenAb();
		return sichere(db, DATEN_VERZEICHNIS, firmaDerApp()!);
	}
};

const passt = (pfad: string, liste: string[]) =>
	liste.some((p) => pfad === p || pfad.startsWith(p + '/'));

/**
 * Eine Person, keine Anmeldung: Die App läuft lokal (Desktop über app://, ohne offenen Port; beim
 * Entwickeln über den Vite-Server auf localhost). Den Rechner schützt das Benutzerkonto des
 * Betriebssystems, die Daten zusätzlich wahlweise das Anwendungspasswort (ADR 0006).
 */
export const handle: Handle = async ({ event, resolve }) => {
	const pfad = event.url.pathname;
	event.locals.nutzer = istEingerichtet(db) ? desktopNutzer(db) : null;
	if (!event.locals.nutzer) {
		// Vor der Einrichtung: Einrichtung, Wiederherstellung aus einer Sicherung, Druckansichten
		if (!passt(pfad, ['/einrichtung', '/druck'])) redirect(303, '/einrichtung');
	} else if (passt(pfad, ['/einrichtung'])) redirect(303, '/');

	const antwort = await resolve(event);
	// SAMEORIGIN statt DENY: eigene PDFs/Belege werden per iframe angezeigt.
	antwort.headers.set('X-Frame-Options', 'SAMEORIGIN');
	antwort.headers.set('Referrer-Policy', 'same-origin');
	antwort.headers.set('X-Content-Type-Options', 'nosniff');
	return antwort;
};

/**
 * Unerwartete Fehler (aus dem eigenen Code, nicht error(404, …) o. Ä.) auf der Konsole und im
 * Fehlerprotokoll (für „Fehler melden“). Nur der Pfad, ohne Suchparameter.
 */
export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	console.error(error);
	protokolliere(db, {
		quelle: 'server',
		pfad: `${event.request.method} ${event.url.pathname}`,
		status: 500,
		meldung: fehlertext(error)
	});
};
