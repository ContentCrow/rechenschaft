/**
 * Datenbankschlüssel der Desktop-App (Plan 4.3, Bedrohungsmodell T1).
 *
 * Der Datenschlüssel ist zufällig (256 Bit) und ändert sich nie. Gespeichert wird er auf genau eine
 * von zwei Arten:
 *
 * - **Schlüsselbund** (Standard): daten/schluessel.bin, verschlüsselt über Electron safeStorage
 *   (Windows DPAPI, macOS Schlüsselbund, Linux libsecret/kwallet).
 * - **Anwendungspasswort**: daten/passwort.json. Der Datenschlüssel ist mit einem aus dem Passwort
 *   abgeleiteten Schlüssel (scrypt) per AES-256-GCM verpackt, ein zweites Mal mit dem
 *   Wiederherstellungscode. Ohne Passwort oder Code kommt niemand an die Daten – auch nicht mit
 *   Zugriff auf das Benutzerkonto.
 *
 * Ohne Schlüsseldienst (Linux ohne Schlüsselbund) ist das Passwort Pflicht: safeStorage fiele sonst
 * auf Klartext zurück. Nie stiller Klartext.
 */
import { safeStorage } from 'electron';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, scrypt } from 'node:crypto';
import {
	closeSync,
	existsSync,
	openSync,
	readdirSync,
	readFileSync,
	readSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';

/** Fehler, die die Person verstehen und beheben kann – werden beim Start angezeigt. */
export class SchluesselFehler extends Error {}

export const MINDESTLAENGE = 10;
const ZWECK = Buffer.from('rechenschaft-datenschluessel-v1');
/**
 * Schlüsselableitung scrypt (speicherhart, 128 MiB, rund eine halbe Sekunde). Argon2id wäre erste
 * Wahl, fehlt aber in Electron: Dessen Node nutzt BoringSSL statt OpenSSL. Das Verfahren steht in
 * der Datei (kdf.name), ein späterer Wechsel bleibt möglich.
 */
const SCRYPT = { N: 2 ** 17, r: 8, p: 1 };
/** Wiederherstellungscode: 20 Zufallsbytes, Base32 ohne verwechselbare Zeichen, 8 Vierergruppen */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const pfade = (verzeichnis) => ({
	bund: join(verzeichnis, 'schluessel.bin'),
	passwort: join(verzeichnis, 'passwort.json'),
	db: join(verzeichnis, 'rechenschaft.db')
});

/** Verschlüsselte Ablagedateien (src/lib/server/dateiKrypto.ts) beginnen mit dieser Kennung */
const DATEI_KENNUNG = Buffer.from('RSDATEI1', 'latin1');

/** Liegt unter dateien/ mindestens eine verschlüsselte Datei? Dann hängt an dem Schlüssel ein Bestand. */
function hatVerschluesselteDateien(verzeichnis) {
	const wurzel = join(verzeichnis, 'dateien');
	if (!existsSync(wurzel)) return false;
	const stapel = [wurzel];
	while (stapel.length) {
		const ordner = stapel.pop();
		for (const e of readdirSync(ordner, { withFileTypes: true })) {
			const pfad = join(ordner, e.name);
			if (e.isDirectory()) stapel.push(pfad);
			else if (e.isFile()) {
				const kopf = Buffer.alloc(DATEI_KENNUNG.length);
				const fd = openSync(pfad, 'r');
				try {
					if (readSync(fd, kopf, 0, kopf.length, 0) === kopf.length && kopf.equals(DATEI_KENNUNG))
						return true;
				} finally {
					closeSync(fd);
				}
			}
		}
	}
	return false;
}

function istKlartext(pfad) {
	if (!existsSync(pfad)) return false;
	const kopf = Buffer.alloc(16);
	const fd = openSync(pfad, 'r');
	try {
		return readSync(fd, kopf, 0, 16, 0) === 16 && kopf.toString('latin1') === 'SQLite format 3\0';
	} finally {
		closeSync(fd);
	}
}

export function schluesseldienstVorhanden() {
	if (!safeStorage.isEncryptionAvailable()) return false;
	// Linux ohne Schlüsselbund: Electron „verschlüsselt“ dann mit einem festen Kennwort
	return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
}

/** Erst vollständig schreiben, dann umbenennen – nie eine halbe Schlüsseldatei */
function schreibeSicher(pfad, inhalt) {
	writeFileSync(`${pfad}.neu`, inhalt, { mode: 0o600 });
	renameSync(`${pfad}.neu`, pfad);
}

// ------------------------------------------------------------------ Verpacken

function verpacke(datenschluessel, schluessel) {
	const iv = randomBytes(12);
	const c = createCipheriv('aes-256-gcm', schluessel, iv);
	c.setAAD(ZWECK);
	const daten = Buffer.concat([c.update(Buffer.from(datenschluessel, 'hex')), c.final()]);
	return {
		iv: iv.toString('base64'),
		daten: daten.toString('base64'),
		tag: c.getAuthTag().toString('base64')
	};
}

/** null bei falschem Schlüssel (GCM-Prüfsumme stimmt nicht) */
function entpacke(paket, schluessel) {
	try {
		const d = createDecipheriv('aes-256-gcm', schluessel, Buffer.from(paket.iv, 'base64'));
		d.setAAD(ZWECK);
		d.setAuthTag(Buffer.from(paket.tag, 'base64'));
		return Buffer.concat([d.update(Buffer.from(paket.daten, 'base64')), d.final()]).toString('hex');
	} catch {
		return null;
	}
}

function ausPasswort(passwort, kdf) {
	if (kdf.name !== 'scrypt') throw new Error(`Unbekanntes Verfahren ${kdf.name}`);
	const { N, r, p } = kdf;
	return new Promise((ok, fehler) =>
		scrypt(
			Buffer.from(passwort.normalize('NFC'), 'utf8'),
			Buffer.from(kdf.salt, 'base64'),
			32,
			{ N, r, p, maxmem: 256 * N * r },
			(e, schluessel) => (e ? fehler(e) : ok(schluessel))
		)
	);
}

/** Code → Bytes; Groß-/Kleinschreibung, Leerzeichen und Bindestriche egal */
function codeBytes(code) {
	const zeichen = String(code).toUpperCase().replace(/[\s-]/g, '');
	if (zeichen.length !== 32 || [...zeichen].some((z) => !ALPHABET.includes(z))) return null;
	let bits = '';
	for (const z of zeichen) bits += ALPHABET.indexOf(z).toString(2).padStart(5, '0');
	return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
}

function neuerCode() {
	const bytes = randomBytes(20);
	const bits = [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('');
	const zeichen = bits
		.match(/.{5}/g)
		.map((b) => ALPHABET[parseInt(b, 2)])
		.join('');
	return zeichen.match(/.{4}/g).join('-');
}

const ausCode = (bytes, salt) =>
	Buffer.from(hkdfSync('sha256', bytes, Buffer.from(salt, 'base64'), ZWECK, 32));

async function passwortDatei(datenschluessel, passwort, wiederherstellung) {
	const kdf = { name: 'scrypt', ...SCRYPT, salt: randomBytes(16).toString('base64') };
	return {
		version: 1,
		kdf,
		passwort: verpacke(datenschluessel, await ausPasswort(passwort, kdf)),
		wiederherstellung
	};
}

function codePaket(datenschluessel) {
	const code = neuerCode();
	const salt = randomBytes(16).toString('base64');
	return { code, paket: { salt, ...verpacke(datenschluessel, ausCode(codeBytes(code), salt)) } };
}

// ------------------------------------------------------------------ Start

/**
 * Ermittelt, wie der Schlüssel beim Start zu holen ist:
 * - { art: 'bund', schluessel } – sofort verfügbar
 * - { art: 'passwort' } – Entsperrfenster nötig (entsperre / wiederherstellen)
 * - { art: 'festlegen' } – kein Schlüsseldienst, neue Daten: Passwort beim ersten Start festlegen
 */
export function startZustand(verzeichnis) {
	const p = pfade(verzeichnis);
	if (existsSync(p.passwort)) {
		// Abbruch beim Festlegen zwischen Schreiben und Löschen: das Passwort gilt
		rmSync(p.bund, { force: true });
		return { art: 'passwort' };
	}
	// Kein verschlüsselter Bestand: weder eine verschlüsselte Datenbank noch verschlüsselte Belege
	const neuOderKlartext =
		(!existsSync(p.db) || istKlartext(p.db)) && !hatVerschluesselteDateien(verzeichnis);
	if (!schluesseldienstVorhanden()) {
		if (neuOderKlartext && !existsSync(p.bund)) return { art: 'festlegen' };
		throw new SchluesselFehler(
			'Auf diesem System steht kein Schlüsseldienst (z. B. GNOME-Schlüsselbund oder KWallet) zur ' +
				'Verfügung, um den Datenbankschlüssel zu öffnen. Die Daten bleiben unverändert. Bitte den ' +
				'Schlüsseldienst einrichten, mit dem die Daten angelegt wurden.'
		);
	}
	if (existsSync(p.bund)) {
		try {
			return { art: 'bund', schluessel: safeStorage.decryptString(readFileSync(p.bund)) };
		} catch (e) {
			// Noch keine verschlüsselte Datenbank: Am alten Schlüssel hängen keine Daten. So etwa, wenn der
			// erste Start abbrach, bevor Chromium seinen safeStorage-Schlüssel (Local State) speichern
			// konnte. Dann einfach neu anlegen statt den Start zu verweigern.
			if (neuOderKlartext) {
				console.warn(
					'Datenbankschlüssel unlesbar, aber noch kein verschlüsselter Bestand – neuer Schlüssel.'
				);
				// Die alte Datei nie überschreiben, sondern beiseitelegen (falls sie doch noch gebraucht wird)
				renameSync(p.bund, `${p.bund}.unlesbar-${Date.now()}`);
				const schluessel = randomBytes(32).toString('hex');
				schreibeSicher(p.bund, safeStorage.encryptString(schluessel));
				return { art: 'bund', schluessel };
			}
			throw new SchluesselFehler(
				'Der Datenbankschlüssel lässt sich nicht entschlüsseln – etwa weil der Datenordner von ' +
					'einem anderen Benutzerkonto oder Rechner stammt. Die Daten bleiben unverändert. ' +
					`(${e.message})`
			);
		}
	}
	if (!neuOderKlartext)
		throw new SchluesselFehler(
			'Die Daten sind verschlüsselt, aber der zugehörige Schlüssel fehlt. Die Daten bleiben unverändert.'
		);
	// Neu (oder Klartext-Bestand, den oeffnen.ts verschlüsselt): erst den Schlüssel sicher ablegen
	const schluessel = randomBytes(32).toString('hex');
	schreibeSicher(p.bund, safeStorage.encryptString(schluessel));
	return { art: 'bund', schluessel };
}

/** Passwort beim Start prüfen; liefert den Datenschlüssel oder null */
export async function entsperre(verzeichnis, passwort) {
	const datei = JSON.parse(readFileSync(pfade(verzeichnis).passwort, 'utf8'));
	return entpacke(datei.passwort, await ausPasswort(String(passwort), datei.kdf));
}

/** Mit Wiederherstellungscode öffnen; liefert den Datenschlüssel oder null */
export function wiederherstellen(verzeichnis, code) {
	const datei = JSON.parse(readFileSync(pfade(verzeichnis).passwort, 'utf8'));
	const bytes = codeBytes(code);
	return bytes
		? entpacke(datei.wiederherstellung, ausCode(bytes, datei.wiederherstellung.salt))
		: null;
}

// ------------------------------------------------------------------ Verwalten (Einstellungen)

export function passwortStatus(verzeichnis) {
	return {
		gesetzt: existsSync(pfade(verzeichnis).passwort),
		pflicht: !schluesseldienstVorhanden()
	};
}

const zuKurz = (passwort) =>
	String(passwort ?? '').length < MINDESTLAENGE
		? `Das Passwort braucht mindestens ${MINDESTLAENGE} Zeichen.`
		: null;

/**
 * Passwort festlegen oder ändern. Beim ersten Festlegen (und nach einer Wiederherstellung) gibt es
 * einen neuen Wiederherstellungscode, beim Ändern bleibt der bisherige gültig.
 */
export async function setzePasswort(
	verzeichnis,
	datenschluessel,
	{ alt, neu, neuerCode = false, nachWiederherstellung = false }
) {
	const p = pfade(verzeichnis);
	const fehler = zuKurz(neu);
	if (fehler) return { ok: false, fehler };
	let wiederherstellung;
	let code;
	if (existsSync(p.passwort) && !nachWiederherstellung) {
		if ((await entsperre(verzeichnis, alt)) !== datenschluessel)
			return { ok: false, fehler: 'Das bisherige Passwort stimmt nicht.' };
		wiederherstellung = JSON.parse(readFileSync(p.passwort, 'utf8')).wiederherstellung;
	}
	if (!wiederherstellung || neuerCode)
		({ code, paket: wiederherstellung } = codePaket(datenschluessel));
	schreibeSicher(
		p.passwort,
		JSON.stringify(await passwortDatei(datenschluessel, String(neu), wiederherstellung))
	);
	rmSync(p.bund, { force: true });
	return { ok: true, wiederherstellungscode: code };
}

/** Passwort entfernen: Schlüssel wieder im Schlüsselbund des Systems */
export async function entfernePasswort(verzeichnis, datenschluessel, { alt }) {
	const p = pfade(verzeichnis);
	if (!existsSync(p.passwort)) return { ok: true };
	if (!schluesseldienstVorhanden())
		return { ok: false, fehler: 'Ohne Schlüsseldienst des Systems ist das Passwort Pflicht.' };
	if ((await entsperre(verzeichnis, alt)) !== datenschluessel)
		return { ok: false, fehler: 'Das Passwort stimmt nicht.' };
	schreibeSicher(p.bund, safeStorage.encryptString(datenschluessel));
	rmSync(p.passwort, { force: true });
	return { ok: true };
}

/** Erster Start ohne Schlüsseldienst: neuen Datenschlüssel anlegen, nur mit Passwort gesichert */
export async function legeMitPasswortAn(verzeichnis, passwort) {
	const fehler = zuKurz(passwort);
	if (fehler) return { ok: false, fehler };
	const datenschluessel = randomBytes(32).toString('hex');
	const { code, paket } = codePaket(datenschluessel);
	schreibeSicher(
		pfade(verzeichnis).passwort,
		JSON.stringify(await passwortDatei(datenschluessel, String(passwort), paket))
	);
	return { ok: true, datenschluessel, wiederherstellungscode: code };
}

// ------------------------------------------------------------------ Wiederherstellung aus einer Sicherung

/**
 * Datenschlüssel vom Notfallblatt in den Schlüsselbund dieses Rechners legen (frischer Rechner,
 * Wiederherstellung). Der bisherige schluessel.bin wird als .vor-wiederherstellung aufgehoben,
 * eine Passwortdatei des leeren Bestands entfällt.
 */
export function legeWiederhergestelltenSchluesselAb(verzeichnis, hex) {
	if (!/^[0-9a-f]{64}$/.test(hex)) return { ok: false, fehler: 'Ungültiger Schlüssel.' };
	if (!schluesseldienstVorhanden())
		return {
			ok: false,
			fehler:
				'Auf diesem System steht kein Schlüsseldienst zur Verfügung (z. B. GNOME-Schlüsselbund). Bitte zuerst einrichten.'
		};
	const p = pfade(verzeichnis);
	if (existsSync(p.bund)) renameSync(p.bund, `${p.bund}.vor-wiederherstellung`);
	rmSync(p.passwort, { force: true });
	schreibeSicher(p.bund, safeStorage.encryptString(hex));
	return { ok: true };
}

/** Nach misslungenem Eintauschen: den vorherigen Schlüssel zurücklegen */
export function stelleSchluesselVorWiederherstellungHer(verzeichnis) {
	const p = pfade(verzeichnis);
	if (existsSync(`${p.bund}.vor-wiederherstellung`))
		renameSync(`${p.bund}.vor-wiederherstellung`, p.bund);
}

export function entferneSchluesselVorWiederherstellung(verzeichnis) {
	rmSync(`${pfade(verzeichnis).bund}.vor-wiederherstellung`, { force: true });
}
