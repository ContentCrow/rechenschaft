// Updates der Desktop-App über GitHub-Releases (electron-updater), Kanäle „stabil“ und „beta“.
// Prüft kurz nach dem Start und dann alle 6 Stunden. Nur im installierten Programm aktiv.
// Die automatische Suche fragt bei GitHub an. Das soll niemand ungefragt hinnehmen müssen, deshalb gibt
// es drei Zustände (`updatesPruefen` in desktop.json): an, aus und noch nicht entschieden. Ohne
// Entscheidung sucht die App nicht von selbst (Einrichtung, sonst UpdateFrage.svelte). „Jetzt suchen“
// geht immer, weil es bewusst ausgelöst wird.
//
// Bis die Pakete signiert sind und die App die Herkunft unabhängig vom Release-Hosting prüft (S6),
// MELDET sie neue Versionen nur – mit Link zur Download-Seite. Sie lädt und installiert nichts
// selbst (ADR 0011): Wer den Release-Kanal kontrolliert, könnte sonst Installer und Prüfsumme
// gemeinsam austauschen, und die App würde sie beim Beenden ausführen.
//
// Ohne Electron-Import: app, ipcMain und autoUpdater kommen von außen (main.mjs), damit sich der
// Ablauf ohne Netz testen lässt (src/lib/server/aktualisierung.spec.ts).

const ERSTE_PRUEFUNG_MS = 60_000;
const ABSTAND_MS = 6 * 60 * 60 * 1000;
/** Erst mit Signaturprüfung (S6) einschalten – siehe ADR 0011 */
const AUTOMATISCH_INSTALLIEREN = false;
/** Download-Seite einer Version (öffentliches Repo, ADR 0009) @param {string} version */
export const releaseSeite = (version) =>
	`https://github.com/ContentCrow/rechenschaft/releases/tag/v${version}`;

/** @typedef {'stabil' | 'beta'} Kanal */

/** Vorabversion nach SemVer: 0.2.0-beta.1, aber nicht 0.2.0+7 @param {string} version */
export const istVorab = (version) => String(version).split('+')[0].includes('-');

/**
 * Ohne eigene Wahl: Wer eine Vorabversion testet, erfährt auch von der nächsten
 * @param {{ updateKanal?: unknown }} einstellungen @param {string} version @returns {Kanal}
 */
export const gewaehlterKanal = ({ updateKanal }, version) =>
	updateKanal === 'stabil' || updateKanal === 'beta'
		? updateKanal
		: istVorab(version)
			? 'beta'
			: 'stabil';

/**
 * „Noch kein stabiles Release“ ist kein Fehler: GitHub leitet /releases/latest dann auf die Übersicht
 * um oder antwortet mit 404/406. Netz- und Serverfehler bleiben Fehler.
 * @param {any} e
 */
export function keinStabilesRelease(e) {
	const text = String(e?.message ?? e);
	if (/net::ERR|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|HttpError: (5|403|429)/.test(text))
		return false;
	return /ensure a production release exists|No published versions/.test(text);
}

/**
 * @param {{ app: { isPackaged: boolean, getVersion: () => string },
 *   ipcMain: { handle: (kanal: string, fn: (...a: any[]) => unknown) => void }, autoUpdater: any,
 *   lese: () => Record<string, unknown>, schreibe: (teil: Record<string, unknown>) => void,
 *   vonEigenerSeite: (ereignis: any) => boolean,
 *   protokolliere?: (eintrag: { quelle: string, meldung: string }) => void, paket?: string }} umgebung
 *   `paket`: Kennung eines Sonderpakets („macos12“, ADR 0013), sonst leer
 */
export function starteAktualisierung({
	app,
	ipcMain,
	autoUpdater,
	lese,
	schreibe,
	vonEigenerSeite,
	protokolliere = () => {},
	paket = ''
}) {
	const melde = (/** @type {{ titel: string, text: string, url: string }} */ m) =>
		/** @type {{ __rechenschaftMelde?: (m: object) => void }} */ (globalThis).__rechenschaftMelde?.(
			m
		);
	const aktiv = app.isPackaged && !process.env.RECHENSCHAFT_KEINE_UPDATES;
	const version = app.getVersion();
	/** @type {{ art: string, version?: string, url?: string, fortschritt?: number, fehler?: string, geprueftAm?: string }} */
	let zustand = { art: aktiv ? 'bereit' : 'aus' };
	const kanal = () => gewaehlterKanal(lese(), version);
	/** true, false oder null (noch nicht entschieden) */
	const automatisch = () =>
		typeof lese().updatesPruefen === 'boolean' ? lese().updatesPruefen : null;

	const stelleKanalEin = () => {
		const beta = kanal() === 'beta';
		// „alpha“ bekommt Alpha, Beta und Stabil, „beta“ überspringt Alphas: nur wer eine Alpha testet
		autoUpdater.channel = !beta ? 'latest' : /-alpha\b/.test(version) ? 'alpha' : 'beta';
		autoUpdater.allowPrerelease = beta;
		// Zurück auf „stabil“ nur mit der nächsten stabilen Version, kein Rückbau
		autoUpdater.allowDowngrade = false;
	};

	const jetzt = () => new Date().toISOString();
	const gescheitert = (/** @type {unknown} */ e) => {
		if (kanal() === 'stabil' && keinStabilesRelease(e)) {
			zustand = { art: 'keine-stabile', geprueftAm: jetzt() };
			return;
		}
		zustand = { art: 'fehler', fehler: kurz(e) };
		protokolliere({ quelle: 'aktualisierung', meldung: kurz(e) });
	};

	const suche = async () => {
		if (!aktiv || ['sucht', 'laedt'].includes(zustand.art)) return;
		try {
			await autoUpdater.checkForUpdates();
		} catch {
			// Das Ereignis „error“ hat den Zustand schon gesetzt
		}
	};

	/** Jede Version je Kanal nur einmal melden, auch über Neustarts hinweg */
	const meldeEinmal = (/** @type {string} */ neu, ohnePaket = false) => {
		const kennung = `${kanal()}:${neu}`;
		if (lese().updateGemeldet === kennung) return;
		schreibe({ updateGemeldet: kennung });
		melde({
			titel: ohnePaket ? 'Neue Version ohne Paket für macOS 12' : 'Neue Version verfügbar',
			text: ohnePaket
				? `Rechenschaft ${neu} braucht macOS 13 oder neuer.`
				: `Rechenschaft ${neu} kann heruntergeladen werden.`,
			url: '/einstellungen/updates'
		});
	};

	if (aktiv) {
		autoUpdater.autoDownload = AUTOMATISCH_INSTALLIEREN;
		autoUpdater.autoInstallOnAppQuit = AUTOMATISCH_INSTALLIEREN;
		autoUpdater.logger = null;
		stelleKanalEin();
		autoUpdater.on('checking-for-update', () => (zustand = { art: 'sucht' }));
		autoUpdater.on(
			'update-not-available',
			() => (zustand = { art: 'aktuell', geprueftAm: jetzt() })
		);
		autoUpdater.on('update-available', (/** @type {{ version: string, macos12?: string }} */ i) => {
			// Ein falsch gekennzeichnetes Release darf niemanden im stabilen Kanal auf eine Vorabversion holen
			if (kanal() === 'stabil' && istVorab(i.version)) {
				zustand = { art: 'keine-stabile', geprueftAm: jetzt() };
				return;
			}
			// latest-mac.yml nennt das Paket für macOS 12, solange es eins gibt (release.mjs). Das normale
			// Intel-Paket startet dort nicht, deshalb keine Aufforderung zum Herunterladen.
			if (paket === 'macos12' && !i.macos12) {
				zustand = { art: 'ohne-paket', version: i.version, geprueftAm: jetzt() };
				meldeEinmal(i.version, true);
				return;
			}
			if (AUTOMATISCH_INSTALLIEREN) {
				zustand = { art: 'laedt', version: i.version, fortschritt: 0 };
				return;
			}
			zustand = { art: 'verfuegbar', version: i.version, url: releaseSeite(i.version) };
			meldeEinmal(i.version);
		});
		autoUpdater.on(
			'download-progress',
			(/** @type {{ percent: number }} */ p) =>
				(zustand = { ...zustand, art: 'laedt', fortschritt: Math.round(p.percent) })
		);
		autoUpdater.on('update-downloaded', (/** @type {{ version: string }} */ i) => {
			zustand = { art: 'heruntergeladen', version: i.version };
			melde({
				titel: 'Update bereit',
				text: `Rechenschaft ${i.version} wird beim Beenden installiert.`,
				url: '/einstellungen/updates'
			});
		});
		autoUpdater.on('error', gescheitert);
		const vonSelbst = () => automatisch() === true && suche();
		setTimeout(vonSelbst, ERSTE_PRUEFUNG_MS).unref?.();
		setInterval(vonSelbst, ABSTAND_MS).unref?.();
	}

	ipcMain.handle('aktualisierung:status', (ereignis) =>
		vonEigenerSeite(ereignis)
			? { aktiv, version, paket, kanal: kanal(), automatisch: automatisch(), zustand }
			: null
	);
	ipcMain.handle('aktualisierung:automatisch', async (ereignis, an) => {
		if (!vonEigenerSeite(ereignis) || typeof an !== 'boolean') return false;
		schreibe({ updatesPruefen: an });
		// Nicht abwarten: Ohne Netz hinge sonst die Einrichtung an der Suche
		if (aktiv && an) void suche();
		return true;
	});
	ipcMain.handle('aktualisierung:kanal', async (ereignis, neu) => {
		if (!vonEigenerSeite(ereignis) || !['stabil', 'beta'].includes(neu)) return false;
		schreibe({ updateKanal: neu });
		if (aktiv) {
			stelleKanalEin();
			// Ein im alten Kanal gefundener Stand gilt nicht mehr (Beta → Stabil)
			if (!['laedt', 'heruntergeladen'].includes(zustand.art)) zustand = { art: 'bereit' };
			if (automatisch()) await suche();
		}
		return true;
	});
	ipcMain.handle('aktualisierung:suchen', async (ereignis) => {
		if (vonEigenerSeite(ereignis)) await suche();
	});
	ipcMain.handle('aktualisierung:neustart', (ereignis) => {
		if (vonEigenerSeite(ereignis) && zustand.art === 'heruntergeladen')
			autoUpdater.quitAndInstall();
	});
}

/** Fehlermeldung ohne Stapel und ohne Pfade/URLs mit Benutzernamen, für die Anzeige @param {any} e */
function kurz(e) {
	const text = String(e?.message ?? e).split('\n')[0];
	return text.length > 200 ? `${text.slice(0, 200)} …` : text;
}
