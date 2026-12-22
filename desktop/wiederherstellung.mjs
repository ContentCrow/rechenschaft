/**
 * Einen aus der Sicherung ausgepackten Stand übernehmen (ADR 0012).
 *
 * Der Server packt den Stand nach wiederherstellung-stand/ aus und prüft ihn
 * (src/lib/server/wiederherstellung.ts). Danach legt `bereiteVor` den Schlüssel vom Notfallblatt dazu
 * und setzt als Letztes die Marke wiederherstellung.json. Erst beim nächsten Start, bevor die Datenbank
 * geöffnet wird, tauscht `uebernimm` alles zusammen ein: Datenbank, Ablage, Schlüssel, Passwortdatei.
 *
 * Es gilt immer genau ein vollständiger Stand. Die Marke ist zugleich das Protokoll des Tauschs:
 *
 *   bereit     Stand und Schlüssel liegen bereit, am bisherigen Bestand ist nichts verändert
 *   tausch     Dateien werden verschoben. Ein Abbruch wird beim nächsten Start zurückgerollt
 *   getauscht  neuer Stand liegt an seinem Platz, hat sich aber noch nicht öffnen lassen
 *   zurueck    neuer Stand ließ sich nicht öffnen: beim nächsten Start zurückrollen
 *
 * `bestaetige` nach dem ersten erfolgreichen Start schließt den Vorgang ab. Der bisherige Bestand bleibt
 * samt Schlüssel in vor-wiederherstellung-<zeit>/ liegen; gelöscht wird er nur mit „Daten zurücksetzen“
 * oder „Alles löschen“.
 *
 * Ohne Electron: Verschlüsseln und Entschlüsseln (safeStorage) kommen von außen, damit sich jeder
 * Abbruchpunkt testen lässt (src/lib/server/standUebernahme.spec.ts).
 */
import { createHmac } from 'node:crypto';
import {
	closeSync,
	existsSync,
	fsyncSync,
	mkdirSync,
	openSync,
	readFileSync,
	renameSync,
	rmdirSync,
	rmSync,
	writeSync
} from 'node:fs';
import { join } from 'node:path';

const MARKE = 'wiederherstellung.json';
const STAND = 'wiederherstellung-stand';
const FEHLER = 'wiederherstellung-fehler.json';
const FERTIG = 'wiederhergestellt.json';
const SCHLUESSEL = 'schluessel.bin';
/**
 * @typedef {{ verschiebe: (von: string, nach: string) => void, schreibe: (pfad: string, inhalt: string | Buffer) => void }} Platte
 * @typedef {{ schluesselPruefwert: string | null, erstelltAm: string, dateien: number, generation?: string }} StandInfo
 * @typedef {{ phase?: string, pruefwert?: string, generation?: string, erstelltAm?: string, dateien?: number,
 *   versuche: number, alt?: string, vorhanden?: string[], grund?: string }} Marke
 * @typedef {{ art: 'abgelehnt', grund: string }} Abgelehnt
 */

/** Alles, was zusammen einen Bestand ausmacht. Wird nur gemeinsam getauscht. */
const BESTAND = [
	'rechenschaft.db',
	'rechenschaft.db-wal',
	'rechenschaft.db-shm',
	'dateien',
	SCHLUESSEL,
	'passwort.json'
];
/** Davon kommt aus der Sicherung (der Rest entfällt) */
const NEU = ['rechenschaft.db', 'dateien', SCHLUESSEL];
/** So oft wird ein unterbrochener Schritt neu versucht, bevor der alte Bestand zurückkommt */
const VERSUCHE = 2;

/** Meldung, die beim Start angezeigt wird: Der Bestand ist gemischt und lässt sich gerade nicht ordnen */
export class UebernahmeFehler extends Error {}

/**
 * Wie schluesselPruefwert in src/lib/server/schnappschuss.ts (ein Test vergleicht beide)
 * @param {string} hex
 */
export const pruefwert = (hex) =>
	createHmac('sha256', Buffer.from(hex, 'hex'))
		.update('rechenschaft-sicherung-pruefwert-v1')
		.digest('hex')
		.slice(0, 32);

/**
 * Verschieben mit kurzer Wiederholung: Virenscanner halten frische Dateien gern einen Moment fest
 * @param {string} von @param {string} nach
 */
function verschiebeGeduldig(von, nach) {
	for (let versuch = 0; ; versuch++) {
		try {
			return renameSync(von, nach);
		} catch (e) {
			const code = /** @type {NodeJS.ErrnoException} */ (e).code ?? '';
			if (versuch >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(code)) throw e;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * 2 ** versuch);
		}
	}
}

/**
 * Vollständig auf die Platte, dann umbenennen: Die Marke ist alt oder neu, nie halb
 * @param {string} pfad @param {string | Buffer} inhalt
 */
function schreibeDauerhaft(pfad, inhalt) {
	const fd = openSync(`${pfad}.neu`, 'w', 0o600);
	try {
		writeSync(fd, Buffer.from(inhalt));
		fsyncSync(fd);
	} finally {
		closeSync(fd);
	}
	renameSync(`${pfad}.neu`, pfad);
}

/** Dateizugriffe, die ein Test scheitern lassen kann @type {Platte} */
const PLATTE = { verschiebe: verschiebeGeduldig, schreibe: schreibeDauerhaft };

/** @param {string} verzeichnis @returns {Marke | null} */
function leseMarke(verzeichnis) {
	const pfad = join(verzeichnis, MARKE);
	if (!existsSync(pfad)) return null;
	try {
		return JSON.parse(readFileSync(pfad, 'utf8'));
	} catch {
		return { versuche: 0 };
	}
}

/** @param {unknown} e */
const ursache = (e) => (e instanceof Error ? e.message : String(e));

/**
 * Schlüssel zum ausgepackten Stand legen und die Übernahme für den nächsten Start vormerken. Wirft,
 * wenn der Schlüssel nicht passt oder sich nicht ablegen lässt; dann ist nichts vorgemerkt.
 *
 * @param {string} verzeichnis
 * @param {{ hex: string, info: StandInfo, verschluessele: (text: string) => Buffer,
 *   entschluessele: (daten: Buffer) => string }} angaben
 * @param {Platte} platte
 */
export function bereiteVor(
	verzeichnis,
	{ hex, info, verschluessele, entschluessele },
	platte = PLATTE
) {
	const stand = join(verzeichnis, STAND);
	if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('Ungültiger Schlüssel.');
	if (!existsSync(join(stand, 'rechenschaft.db')))
		throw new Error('Der ausgepackte Stand fehlt. Bitte die Wiederherstellung neu beginnen.');
	if (info.schluesselPruefwert && info.schluesselPruefwert !== pruefwert(hex))
		throw new Error('Der Schlüssel gehört nicht zu dieser Sicherung.');
	const datei = join(stand, SCHLUESSEL);
	platte.schreibe(datei, verschluessele(hex));
	// Einmal zurücklesen: Was der Schlüsselbund jetzt nicht öffnet, öffnet er nach dem Neustart auch nicht
	if (entschluessele(readFileSync(datei)) !== hex)
		throw new Error('Der Schlüsselbund dieses Rechners hat den Schlüssel nicht richtig abgelegt.');
	rmSync(join(verzeichnis, FEHLER), { force: true });
	platte.schreibe(
		join(verzeichnis, MARKE),
		JSON.stringify({
			version: 1,
			phase: 'bereit',
			pruefwert: pruefwert(hex),
			generation: info.generation,
			erstelltAm: info.erstelltAm,
			dateien: info.dateien,
			versuche: 0
		})
	);
}

/**
 * Alle Teile des bisherigen Bestands zurück an ihren Platz; beliebig oft wiederholbar
 * @param {string} verzeichnis @param {Marke} marke @param {Platte} platte
 */
function rolleZurueck(verzeichnis, marke, platte) {
	if (!marke.alt) return;
	const alt = join(verzeichnis, marke.alt);
	for (const name of BESTAND) {
		const aktiv = join(verzeichnis, name);
		const gesichert = join(alt, name);
		const warDa = marke.vorhanden?.includes(name);
		// Noch nie verschoben: An dem Platz liegt der bisherige Teil
		if (warDa && !existsSync(gesichert)) continue;
		if (existsSync(aktiv)) {
			// Teil des neuen Stands
			const neu = join(verzeichnis, STAND, name);
			mkdirSync(join(verzeichnis, STAND), { recursive: true });
			platte.verschiebe(aktiv, existsSync(neu) ? `${neu}-${Date.now()}` : neu);
		}
		if (warDa) platte.verschiebe(gesichert, aktiv);
	}
	try {
		rmdirSync(alt);
	} catch {
		// nicht leer oder schon weg
	}
}

/**
 * Übernahme aufgeben: Der bisherige Bestand gilt, der Grund steht auf der Einrichtungsseite
 * @param {string} verzeichnis @param {string} grund @param {Platte} platte @returns {Abgelehnt}
 */
function gibAuf(verzeichnis, grund, platte) {
	try {
		platte.schreibe(
			join(verzeichnis, FEHLER),
			JSON.stringify({ grund, am: new Date().toISOString() })
		);
	} catch {
		// Nur die Erklärung fehlt dann; der bisherige Bestand ist vollständig
	}
	rmSync(join(verzeichnis, MARKE), { force: true });
	rmSync(join(verzeichnis, STAND), { recursive: true, force: true });
	return { art: 'abgelehnt', grund };
}

/**
 * Beim Start, vor dem Öffnen der Datenbank. Liefert null (nichts vorgemerkt), `getauscht` (neuer Stand
 * liegt bereit, nach dem Serverstart `bestaetige` aufrufen) oder `abgelehnt` (bisheriger Bestand gilt).
 * Wirft UebernahmeFehler, wenn der Bestand gemischt ist und sich gerade nicht zurückrollen lässt –
 * dann darf die App nicht starten.
 *
 * @param {string} verzeichnis
 * @param {(daten: Buffer) => string} entschluessele
 * @param {Platte} platte
 * @returns {{ art: 'getauscht' } | Abgelehnt | null}
 */
export function uebernimm(verzeichnis, entschluessele, platte = PLATTE) {
	const marke = leseMarke(verzeichnis);
	if (!marke) return null;
	const stand = join(verzeichnis, STAND);
	/** @param {Partial<Marke>} teil */
	const merke = (teil) => {
		Object.assign(marke, teil);
		platte.schreibe(join(verzeichnis, MARKE), JSON.stringify(marke));
	};
	const zurueck = () => {
		try {
			rolleZurueck(verzeichnis, marke, platte);
		} catch (e) {
			throw new UebernahmeFehler(
				'Eine Wiederherstellung wurde unterbrochen, und die bisherigen Daten lassen sich gerade nicht ' +
					'zurückholen. Es ist nichts gelöscht. Schließe andere Programme, die auf den Datenordner ' +
					`zugreifen, und starte Rechenschaft erneut. (${ursache(e)})`,
				{ cause: e }
			);
		}
	};

	if (marke.phase === 'zurueck') {
		zurueck();
		return gibAuf(
			verzeichnis,
			marke.grund ?? 'Der wiederhergestellte Stand ließ sich nicht öffnen.',
			platte
		);
	}
	if (marke.phase === 'getauscht') {
		// Der erste Start mit dem neuen Stand brach ab (Absturz, Stromausfall): noch einmal versuchen
		if (marke.versuche < VERSUCHE) {
			merke({ versuche: marke.versuche + 1 });
			return { art: 'getauscht' };
		}
		zurueck();
		return gibAuf(verzeichnis, 'Der wiederhergestellte Stand ließ sich nicht öffnen.', platte);
	}
	if (marke.phase === 'tausch') {
		zurueck();
		if (marke.versuche >= VERSUCHE)
			return gibAuf(verzeichnis, 'Die Übernahme wurde mehrmals unterbrochen.', platte);
		merke({ phase: 'bereit', alt: undefined, vorhanden: undefined });
	} else if (marke.phase !== 'bereit')
		return gibAuf(verzeichnis, 'Die Vormerkung war unlesbar.', platte);

	// Passen Stand und Schlüssel zusammen? Vorher wird nichts angefasst.
	try {
		if (!existsSync(join(stand, 'rechenschaft.db')))
			throw new Error('Der ausgepackte Stand fehlt.');
		let hex;
		try {
			hex = entschluessele(readFileSync(join(stand, SCHLUESSEL)));
		} catch (e) {
			throw new Error(`Der Schlüsselbund gibt den Schlüssel nicht heraus (${ursache(e)}).`, {
				cause: e
			});
		}
		if (pruefwert(hex) !== marke.pruefwert)
			throw new Error('Der abgelegte Schlüssel passt nicht zum Stand.');
	} catch (e) {
		return gibAuf(verzeichnis, ursache(e), platte);
	}

	try {
		const alt = `vor-wiederherstellung-${Date.now()}`;
		const vorhanden = BESTAND.filter((n) => existsSync(join(verzeichnis, n)));
		merke({ phase: 'tausch', versuche: marke.versuche + 1, alt, vorhanden });
		mkdirSync(join(verzeichnis, alt), { recursive: true });
		for (const n of vorhanden) platte.verschiebe(join(verzeichnis, n), join(verzeichnis, alt, n));
		for (const n of NEU)
			if (existsSync(join(stand, n))) platte.verschiebe(join(stand, n), join(verzeichnis, n));
		merke({ phase: 'getauscht', versuche: 1 });
	} catch (e) {
		zurueck();
		return gibAuf(verzeichnis, `Die Dateien ließen sich nicht tauschen (${ursache(e)}).`, platte);
	}
	return { art: 'getauscht' };
}

/**
 * Der neue Stand ist offen: Vorgang abschließen
 * @param {string} verzeichnis @param {Platte} platte
 */
export function bestaetige(verzeichnis, platte = PLATTE) {
	const marke = leseMarke(verzeichnis);
	if (marke?.phase !== 'getauscht') return;
	platte.schreibe(
		join(verzeichnis, FERTIG),
		JSON.stringify({
			erstelltAm: marke.erstelltAm,
			dateien: marke.dateien,
			generation: marke.generation,
			am: new Date().toISOString()
		})
	);
	rmSync(join(verzeichnis, MARKE), { force: true });
	rmSync(join(verzeichnis, STAND), { recursive: true, force: true });
}

/**
 * Der neue Stand ließ sich nicht öffnen. Zurückgerollt wird erst beim nächsten Start: Die Datenbank
 * kann in diesem Lauf noch offen sein, und Windows verschiebt keine offenen Dateien.
 * @param {string} verzeichnis @param {string} grund @param {Platte} platte
 */
export function merkeRueckkehrVor(verzeichnis, grund, platte = PLATTE) {
	const marke = leseMarke(verzeichnis);
	if (marke?.phase !== 'getauscht') return false;
	platte.schreibe(
		join(verzeichnis, MARKE),
		JSON.stringify({ ...marke, phase: 'zurueck', grund: String(grund).slice(0, 500) })
	);
	return true;
}
