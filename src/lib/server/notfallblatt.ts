import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { sicherungEinstellungen } from './db/schema';
import { einstellungen, zieleListe } from './sicherung';
import { schluesselPruefwert } from './schnappschuss';

/**
 * Notfallblatt (Plan 5.2): alles, was zur Wiederherstellung auf einem fremden Rechner nötig ist –
 * ohne alten Schlüsselbund. Wird ausgedruckt und getrennt vom Rechner aufbewahrt.
 * - Sicherungspasswort (öffnet die restic-Archive)
 * - Wiederherstellungsschlüssel = Datenschlüssel (öffnet Datenbank und Belege), mit Prüfwert
 * - Ziele mit Adresse; bei S3 auch die Zugangsdaten (bei SFTP genügt der Login beim Anbieter)
 *
 * Bestätigt wird eine Fassung (Hash von Passwort und Schlüssel). Ändert sich eins davon, ist das
 * gedruckte Blatt veraltet und muss neu bestätigt werden. In der Desktop-App ist das vor dem
 * ersten Rechnungsabschluss Pflicht.
 */
const datenschluessel = () =>
	(globalThis as { __rechenschaftDbSchluessel?: string }).__rechenschaftDbSchluessel ?? null;

/** 64 Hex-Zeichen in Vierergruppen, 8 je Zeile – gut abzutippen */
export const gruppiere = (hex: string) =>
	(hex.toUpperCase().match(/.{4}/g) ?? []).reduce<string[]>((zeilen, g, i) => {
		if (i % 8 === 0) zeilen.push(g);
		else zeilen[zeilen.length - 1] += ` ${g}`;
		return zeilen;
	}, []);

function fassung(passwort: string, schluessel: string | null) {
	return createHash('sha256')
		.update(`${passwort}\n${schluessel ?? ''}`)
		.digest('hex')
		.slice(0, 16);
}

export function notfallblattInhalt(db: DB) {
	const e = einstellungen(db);
	const schluessel = datenschluessel();
	return {
		erstellt: new Date().toISOString(),
		passwort: e.passwort,
		schluessel: schluessel ? gruppiere(schluessel) : null,
		pruefwert: schluessel ? schluesselPruefwert(schluessel).slice(0, 8).toUpperCase() : null,
		fassung: fassung(e.passwort, schluessel),
		ziele: zieleListe(db).map((z) => ({
			name: z.name,
			art: z.art,
			adresse: z.adresse,
			s3:
				z.art === 's3'
					? { schluesselId: z.zugang?.schluesselId ?? '', geheim: z.zugang?.geheim ?? '' }
					: null
		}))
	};
}

/** Ist das bestätigte Blatt noch gültig? */
export function notfallblattAktuell(db: DB) {
	const e = einstellungen(db);
	return Boolean(
		e.notfallblattBestaetigtAm && e.notfallblattFassung === fassung(e.passwort, datenschluessel())
	);
}

export function bestaetigeNotfallblatt(db: DB) {
	const e = einstellungen(db);
	db.update(sicherungEinstellungen)
		.set({
			notfallblattBestaetigtAm: new Date(),
			notfallblattFassung: fassung(e.passwort, datenschluessel()),
			geaendertAm: new Date()
		})
		.where(eq(sicherungEinstellungen.id, 1))
		.run();
}

/** Nur in der Desktop-App: Grund, warum noch nicht abgeschlossen werden darf (sonst null) */
export function notfallblattFehlt(db: DB): string | null {
	if (process.env.RECHENSCHAFT_DESKTOP !== '1' || notfallblattAktuell(db)) return null;
	return 'Bitte zuerst das Notfallblatt ausdrucken und bestätigen (Einstellungen → Datensicherung). Ohne es lassen sich die verschlüsselten Daten nach einem Rechnerverlust nicht wiederherstellen.';
}
