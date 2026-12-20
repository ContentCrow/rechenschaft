/**
 * Kennzahlen einer Firma zum Abgleich nach Umzug oder Wiederherstellung (Plan S3): Stimmen sie nach
 * dem Import mit der Quelle überein, ist nichts verloren gegangen – gleiche Zeilen, identische
 * Originale (Prüfsummen), gleiche offene Posten, gleiche EÜR- und DATEV-Ergebnisse je Jahr.
 *
 * Die Werte sind bewusst einfache Zahlen bzw. Prüfsummen über die Fachergebnisse; sie stehen ab
 * Exportversion 2 im Manifest (docs/ARCHIVFORMAT.md).
 */
import { createHash } from 'node:crypto';
import type { DB } from './db/oeffnen';
import { TABELLEN } from './vollexport';
import { listeRechnungen } from './rechnungen';
import { euerBericht, euerJahre } from './euer';
import { datevBuchungen, leseDatevEinstellungen } from './datevExport';

/**
 * Stand der Berechnung von EÜR- und DATEV-Prüfsummen. Erhöhen, sobald eine Änderung am Programm aus
 * denselben Daten andere Buchungen macht – sonst ließen sich ältere Sicherungen und Exporte nicht
 * mehr einspielen. 2: Erlöse nach Steuersatz, Vorsteuerschlüssel bei Anlagen.
 */
const RECHENSTAND = 2;

export interface Kennzahlen {
	/** Fehlt bei Rechenstand 1 */
	rechenstand?: number;
	/** Zeilen je exportierter Tabelle */
	zeilen: Record<string, number>;
	/** Zahl der Dateien und SHA-256 über alle Datei-Prüfsummen (sortiert) */
	dateien: { anzahl: number; pruefsumme: string };
	/** Summe der offenen Beträge abgeschlossener Rechnungen in Cent */
	offenePostenCent: number;
	/** Je Jahr: Prüfsumme über das EÜR-Ergebnis und über die DATEV-Buchungen, dazu deren Summe */
	jahre: Record<string, { euer: string; datev: string; datevCent: number }>;
}

const hash = (wert: unknown) =>
	createHash('sha256').update(JSON.stringify(wert)).digest('hex').slice(0, 32);

export function kennzahlen(db: DB, firmaId: number): Kennzahlen {
	const c = db.$client;
	const zeilen = Object.fromEntries(
		TABELLEN.map((t) => [
			t.name,
			(
				c.prepare(`SELECT count(*) AS n FROM "${t.name}" WHERE ${t.filter}`).get(firmaId) as {
					n: number;
				}
			).n
		])
	);
	const hashes = (
		c.prepare('SELECT sha256 FROM dateien WHERE firma_id = ? ORDER BY sha256').all(firmaId) as {
			sha256: string;
		}[]
	).map((d) => d.sha256);
	const offenePostenCent = listeRechnungen(db, firmaId)
		.filter((r) => r.nummer)
		.reduce((s, r) => s + r.offenCent, 0);
	const datevE = leseDatevEinstellungen(db, firmaId);
	const jahre: Kennzahlen['jahre'] = {};
	// Fester Stichtag, damit Quelle und Ziel dieselben Jahre betrachten
	for (const jahr of euerJahre(db, firmaId, new Date('2000-01-01'))) {
		const b = datevBuchungen(db, firmaId, jahr, datevE).buchungen;
		jahre[jahr] = {
			// Ohne `quelle`: Kennungen der Datenbank gehören nicht zum Buchungsinhalt
			euer: hash(euerBericht(db, firmaId, jahr).ergebnis),
			datev: hash(b.map(({ quelle: _quelle, ...buchung }) => buchung)),
			datevCent: b.reduce((s, x) => s + x.cent, 0)
		};
	}
	return {
		rechenstand: RECHENSTAND,
		zeilen,
		dateien: { anzahl: hashes.length, pruefsumme: hash(hashes) },
		offenePostenCent,
		jahre
	};
}

/**
 * Abweichungen als lesbare Sätze (leer = alles gleich). Stammt `soll` aus einer Version, die EÜR und
 * DATEV anders berechnet hat, zählen nur Zeilen, Dateien und offene Posten.
 */
export function vergleicheKennzahlen(soll: Kennzahlen, ist: Kennzahlen): string[] {
	const a: string[] = [];
	for (const [t, n] of Object.entries(soll.zeilen))
		if ((ist.zeilen[t] ?? 0) !== n) a.push(`${t}: ${n} erwartet, ${ist.zeilen[t] ?? 0} vorhanden.`);
	if (soll.dateien.anzahl !== ist.dateien.anzahl)
		a.push(`Dateien: ${soll.dateien.anzahl} erwartet, ${ist.dateien.anzahl} vorhanden.`);
	else if (soll.dateien.pruefsumme !== ist.dateien.pruefsumme)
		a.push('Dateien: Prüfsummen weichen ab.');
	if (soll.offenePostenCent !== ist.offenePostenCent)
		a.push(
			`Offene Posten: ${soll.offenePostenCent / 100} € erwartet, ${ist.offenePostenCent / 100} € vorhanden.`
		);
	if ((soll.rechenstand ?? 1) !== (ist.rechenstand ?? 1)) return a;
	for (const [jahr, s] of Object.entries(soll.jahre)) {
		const i = ist.jahre[jahr];
		if (!i) a.push(`EÜR ${jahr} fehlt.`);
		else {
			if (s.euer !== i.euer) a.push(`EÜR ${jahr} weicht ab.`);
			if (s.datev !== i.datev) a.push(`DATEV ${jahr} weicht ab.`);
		}
	}
	return a;
}
