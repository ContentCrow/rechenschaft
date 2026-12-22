import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { eq, inArray, or } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import {
	anmeldungen,
	dateien,
	ereignisse,
	fehlerprotokoll,
	firmen,
	nutzer,
	sicherungEinstellungen,
	sicherungsLaeufe,
	sicherungsZiele
} from './db/schema';
import { TABELLEN } from './vollexport';
import { entferneAusAblage } from './dateien';
import { STANDARD_AUS } from '#lib/domain/module.js';
import { legeStandardsAn } from './einrichtung';
import { heuteIso } from '#lib/domain/datum.js';

// „Daten zurücksetzen“ und „Konto löschen“. Beides ist endgültig: Zeilen werden gelöscht, Dateien
// entfernt und die Datenbankdatei anschließend neu geschrieben (VACUUM), damit gelöschte Inhalte
// nicht in freien Seiten der Datei weiterbestehen. Externe Sicherungen (restic-Archive) liegen
// außerhalb der App und müssen dort gelöscht werden.

export const BESTAETIGUNG = { zuruecksetzen: 'ZURÜCKSETZEN', loeschen: 'LÖSCHEN' } as const;

/** Firmenbezogene Tabellen, die nicht im Export stehen (gerätebezogen bzw. flüchtig). */
const WEITERE_FIRMEN_TABELLEN = ['push_abos', 'benachrichtigungen'];

function dateiPfadeDerFirma(db: DB, firmaId: number) {
	return db
		.select({ pfad: dateien.pfad })
		.from(dateien)
		.where(eq(dateien.firmaId, firmaId))
		.all()
		.map((d) => d.pfad);
}

function entferneDateien(basis: string, pfade: string[]) {
	for (const p of pfade) entferneAusAblage(basis, p);
}

/** Alle Zeilen einer Firma löschen (Kinder vor Eltern); die Firmenzeile selbst nur auf Wunsch. */
function loescheFirmenZeilen(db: DB, firmaId: number, mitFirma: boolean) {
	for (const t of WEITERE_FIRMEN_TABELLEN)
		db.$client.prepare(`DELETE FROM "${t}" WHERE firma_id = ?`).run(firmaId);
	for (const t of [...TABELLEN].reverse()) {
		if (t.name === 'firmen') continue;
		db.$client.prepare(`DELETE FROM "${t.name}" WHERE ${t.filter}`).run(firmaId);
	}
	if (mitFirma) {
		// Nutzer der Firma (Sitzungen hängen per Fremdschlüssel daran und werden mitgelöscht)
		db.delete(nutzer).where(eq(nutzer.firmaId, firmaId)).run();
		db.delete(firmen).where(eq(firmen.id, firmaId)).run();
	}
}

/**
 * Kopien, die Daten aller Firmen enthalten können: Papierkorb, Import-Zwischenordner,
 * Datenbank-Sicherungen vor Updates/Migrationen, der Bestand vor einer Wiederherstellung und
 * Arbeitsordner der Datensicherung. Die Versionsdatei des Update-Skripts bleibt.
 */
function entferneArchive(basis: string) {
	for (const ordner of ['papierkorb', 'import-tmp'])
		rmSync(join(basis, ordner), { recursive: true, force: true });
	for (const d of existsSync(basis) ? readdirSync(basis) : [])
		if (d.startsWith('vor-wiederherstellung-'))
			rmSync(join(basis, d), { recursive: true, force: true });
		else if (d.startsWith('export-stand-') || ['sicherung-stand', 'sicherung-probe'].includes(d))
			entferneWennFrei(join(basis, d));
	const upd = join(basis, 'update');
	if (existsSync(upd))
		for (const d of readdirSync(upd))
			if (/\.db(-wal|-shm)?$/.test(d)) rmSync(join(upd, d), { force: true });
}

/** Arbeitsordner, die ein laufender Vorgang noch benutzen kann – sonst entfernt sie der nächste Start */
function entferneWennFrei(ordner: string) {
	try {
		rmSync(ordner, { recursive: true, force: true });
	} catch {
		// unter Windows gesperrt, solange restic darin arbeitet
	}
}

/** Datenbankdatei neu schreiben: gelöschte Inhalte verschwinden auch physisch. */
function verdichte(db: DB) {
	db.$client.pragma('wal_checkpoint(TRUNCATE)');
	db.$client.exec('VACUUM');
	db.$client.pragma('wal_checkpoint(TRUNCATE)');
}

/**
 * Daten zurücksetzen: alle Daten, Dokumente und Einstellungen der Firma löschen und die
 * Grundausstattung neu anlegen. Anmeldekonto und Protokolle bleiben.
 */
export function setzeDatenZurueck(db: DB, basis: string, firmaId: number) {
	const pfade = dateiPfadeDerFirma(db, firmaId);
	db.transaction((tx) => {
		// better-sqlite3: ein Verbindungsobjekt – db.$client läuft innerhalb dieser Transaktion
		loescheFirmenZeilen(db, firmaId, false);
		const n = tx
			.select({ name: nutzer.name, email: nutzer.email })
			.from(nutzer)
			.where(eq(nutzer.firmaId, firmaId))
			.get();
		tx.update(firmen)
			.set({
				name: n?.name || 'Meine Firma',
				inhaberVorname: '',
				inhaberNachname: '',
				strasse: '',
				plz: '',
				ort: '',
				land: 'DE',
				email: n?.email ?? '',
				telefon: '',
				website: '',
				steuernummer: '',
				ustIdnr: '',
				bankName: '',
				iban: '',
				bic: '',
				logoDateiId: null,
				euerWaehrung: '',
				deaktivierteModule: STANDARD_AUS,
				tabellenSpalten: null,
				geaendertAm: new Date()
			})
			.where(eq(firmen.id, firmaId))
			.run();
		legeStandardsAn(tx, firmaId, {
			naechsteRechnungsnummer: 1,
			naechsteKundennummer: 10001,
			kleinunternehmerSeit: heuteIso()
		});
	});
	entferneDateien(basis, pfade);
	entferneArchive(basis);
	verdichte(db);
}

/**
 * Konto löschen: Firma mit allen Daten, Dokumenten und Nutzern löschen, dazu deren
 * Anmeldeprotokoll. Ist danach niemand mehr da, werden auch alle übrigen Protokolle und
 * instanzweiten Dateien entfernt – die Instanz startet wieder mit der Einrichtung.
 */
export function loescheKonto(db: DB, basis: string, firmaId: number) {
	const pfade = dateiPfadeDerFirma(db, firmaId);
	const konten = db
		.select({ id: nutzer.id, email: nutzer.email })
		.from(nutzer)
		.where(eq(nutzer.firmaId, firmaId))
		.all();
	db.transaction((tx) => {
		if (konten.length)
			tx.delete(anmeldungen)
				.where(
					or(
						inArray(
							anmeldungen.nutzerId,
							konten.map((k) => k.id)
						),
						inArray(
							anmeldungen.email,
							konten.map((k) => k.email)
						)
					)
				)
				.run();
		if (konten.length)
			tx.delete(ereignisse)
				.where(
					or(
						inArray(
							ereignisse.nutzerId,
							konten.map((k) => k.id)
						),
						inArray(
							ereignisse.email,
							konten.map((k) => k.email)
						)
					)
				)
				.run();
		loescheFirmenZeilen(db, firmaId, true);
	});
	entferneDateien(basis, pfade);
	entferneArchive(basis);
	const leer = db.select({ id: nutzer.id }).from(nutzer).get() === undefined;
	if (leer) {
		db.delete(anmeldungen).run();
		db.delete(fehlerprotokoll).run();
		db.delete(ereignisse).run();
		// Zugangsdaten und Passwort der Datensicherung; die Archive an den Zielen bleiben
		db.delete(sicherungsLaeufe).run();
		db.delete(sicherungsZiele).run();
		db.delete(sicherungEinstellungen).run();
		for (const o of ['sicherung-cache', 'sicherung-ssh']) entferneWennFrei(join(basis, o));
		rmSync(join(basis, 'dateien'), { recursive: true, force: true });
		for (const p of [
			'vapid.json',
			'wiederhergestellt.json',
			join('backup', 'protokoll.log'),
			join('backup', 'status.json'),
			join('backup', 'lebenszeichen'),
			join('update', 'protokoll.log')
		])
			rmSync(join(basis, p), { force: true });
	}
	verdichte(db);
	return { instanzLeer: leer };
}

/** Bestätigung für endgültige Aktionen: das getippte Bestätigungswort. Liefert Fehlertext oder null. */
export function pruefeBestaetigung(f: FormData, wort: string): string | null {
	return String(f.get('bestaetigung') ?? '').trim() === wort
		? null
		: `Bitte zur Bestätigung „${wort}“ eintippen.`;
}
