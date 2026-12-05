// Updates der Desktop-App über GitHub-Releases (electron-updater), Kanäle „stabil“ und „beta“.
// Prüft kurz nach dem Start und dann alle 6 Stunden. Nur im installierten Programm aktiv.
// Die automatische Suche lässt sich abschalten (`updatesPruefen: false` in desktop.json; Einrichtung
// und Einstellungen → Updates): Sie fragt bei GitHub an, und das soll niemand ungefragt hinnehmen
// müssen. „Jetzt suchen“ geht auch dann, weil es bewusst ausgelöst wird.
//
// Bis die Pakete signiert sind und die App die Herkunft unabhängig vom Release-Hosting prüft (S6),
// MELDET sie neue Versionen nur – mit Link zur Download-Seite. Sie lädt und installiert nichts
// selbst (ADR 0011): Wer den Release-Kanal kontrolliert, könnte sonst Installer und Prüfsumme
// gemeinsam austauschen, und die App würde sie beim Beenden ausführen.
import { app, ipcMain } from 'electron';
import updaterPaket from 'electron-updater';

const { autoUpdater } = updaterPaket;
const ERSTE_PRUEFUNG_MS = 60_000;
const ABSTAND_MS = 6 * 60 * 60 * 1000;
/** Erst mit Signaturprüfung (S6) einschalten – siehe ADR 0011 */
const AUTOMATISCH_INSTALLIEREN = false;
/** Download-Seite einer Version (öffentliches Repo, ADR 0009) */
export const releaseSeite = (version) =>
	`https://github.com/ContentCrow/rechenschaft/releases/tag/v${version}`;

/** @typedef {'stabil' | 'beta'} Kanal */

/**
 * @param {{ lese: () => Record<string, unknown>, schreibe: (teil: Record<string, unknown>) => void,
 *   vonEigenerSeite: (ereignis: Electron.IpcMainInvokeEvent) => boolean,
 *   protokolliere?: (eintrag: { quelle: string, meldung: string }) => void }} umgebung
 */
export function starteAktualisierung({
	lese,
	schreibe,
	vonEigenerSeite,
	protokolliere = () => {}
}) {
	const aktiv = app.isPackaged && !process.env.RECHENSCHAFT_KEINE_UPDATES;
	/** @type {{ art: string, version?: string, fortschritt?: number, fehler?: string, geprueftAm?: string }} */
	let zustand = { art: aktiv ? 'bereit' : 'aus' };
	const kanal = () => (lese().updateKanal === 'beta' ? 'beta' : 'stabil');
	const automatisch = () => lese().updatesPruefen !== false;

	const stelleKanalEin = () => {
		const beta = kanal() === 'beta';
		autoUpdater.channel = beta ? 'beta' : 'latest';
		autoUpdater.allowPrerelease = beta;
		// Zurück auf „stabil“ nur mit der nächsten stabilen Version, kein Rückbau
		autoUpdater.allowDowngrade = false;
	};

	const suche = async () => {
		if (!aktiv || ['sucht', 'laedt'].includes(zustand.art)) return;
		try {
			await autoUpdater.checkForUpdates();
		} catch (e) {
			zustand = { art: 'fehler', fehler: kurz(e) };
		}
	};

	if (aktiv) {
		autoUpdater.autoDownload = AUTOMATISCH_INSTALLIEREN;
		autoUpdater.autoInstallOnAppQuit = AUTOMATISCH_INSTALLIEREN;
		autoUpdater.logger = null;
		stelleKanalEin();
		autoUpdater.on('checking-for-update', () => (zustand = { art: 'sucht' }));
		autoUpdater.on(
			'update-not-available',
			() => (zustand = { art: 'aktuell', geprueftAm: new Date().toISOString() })
		);
		autoUpdater.on('update-available', (i) => {
			if (AUTOMATISCH_INSTALLIEREN) {
				zustand = { art: 'laedt', version: i.version, fortschritt: 0 };
				return;
			}
			const schonGemeldet = zustand.art === 'verfuegbar' && zustand.version === i.version;
			zustand = { art: 'verfuegbar', version: i.version, url: releaseSeite(i.version) };
			if (!schonGemeldet)
				globalThis.__rechenschaftMelde?.({
					titel: 'Neue Version verfügbar',
					text: `Rechenschaft ${i.version} kann heruntergeladen werden.`,
					url: '/einstellungen/updates'
				});
		});
		autoUpdater.on(
			'download-progress',
			(p) => (zustand = { ...zustand, art: 'laedt', fortschritt: Math.round(p.percent) })
		);
		autoUpdater.on('update-downloaded', (i) => {
			zustand = { art: 'heruntergeladen', version: i.version };
			globalThis.__rechenschaftMelde?.({
				titel: 'Update bereit',
				text: `Rechenschaft ${i.version} wird beim Beenden installiert.`,
				url: '/einstellungen/updates'
			});
		});
		autoUpdater.on('error', (e) => {
			zustand = { art: 'fehler', fehler: kurz(e) };
			protokolliere({ quelle: 'aktualisierung', meldung: kurz(e) });
		});
		const vonSelbst = () => automatisch() && suche();
		setTimeout(vonSelbst, ERSTE_PRUEFUNG_MS).unref?.();
		setInterval(vonSelbst, ABSTAND_MS).unref?.();
	}

	ipcMain.handle('aktualisierung:status', (ereignis) =>
		vonEigenerSeite(ereignis)
			? { aktiv, version: app.getVersion(), kanal: kanal(), automatisch: automatisch(), zustand }
			: null
	);
	ipcMain.handle('aktualisierung:automatisch', async (ereignis, an) => {
		if (!vonEigenerSeite(ereignis) || typeof an !== 'boolean') return false;
		schreibe({ updatesPruefen: an });
		if (aktiv && an) await suche();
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

/** Fehlermeldung ohne Stapel und ohne Pfade/URLs mit Benutzernamen, für die Anzeige */
function kurz(e) {
	const text = String(e?.message ?? e).split('\n')[0];
	return text.length > 200 ? `${text.slice(0, 200)} …` : text;
}
