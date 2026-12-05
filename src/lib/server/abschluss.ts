/**
 * Rechnungsabschluss als ein Vorgang (Plan 4.4): Nummer vergeben, Daten einfrieren und die
 * E-Rechnung archivieren geschehen in derselben Transaktion. Früher kam das XML erst danach – brach
 * dieser zweite Schritt ab, stand eine vergebene Nummer ohne E-Rechnung da.
 */
import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { rechnungen } from './db/schema';
import { holeRechnung, NichtBearbeitbarFehler, schliesseAb } from './rechnungen';
import { archiviereXRechnung, eRechnungAusstellbar, pruefeERechnungZu } from './xrechnung';
import { notfallblattFehlt } from './notfallblatt';

export type AbschlussErgebnis =
	| { ok: true; nummer: string; warnungen: string[]; wiederholt: boolean }
	| { ok: false; fehler: string[] };

/**
 * Schließt eine Rechnung samt E-Rechnung ab. `vorgang` (eine beim Laden der Seite vergebene
 * Kennung) macht den Aufruf wiederholbar: Ein zweiter Versuch mit derselben Kennung liefert
 * dieselbe Nummer statt eines Fehlers.
 */
export function schliesseRechnungAb(
	db: DB,
	basis: string,
	firmaId: number,
	id: number,
	nutzerId: number,
	vorgang?: string
): AbschlussErgebnis {
	const r = holeRechnung(db, firmaId, id);
	if (!r) throw new Error('Rechnung nicht gefunden');
	if (r.status === 'entwurf') {
		// Desktop: ohne bestätigtes Notfallblatt kein Abschluss (Plan S4, Prüfberichte 23.11.2026)
		const blatt = notfallblattFehlt(db);
		if (blatt) return { ok: false, fehler: [blatt] };
		const eFehler = pruefeERechnungZu(db, r).fehler;
		if (eFehler.length) return { ok: false, fehler: eFehler };
	}
	try {
		return schliesseAb(db, firmaId, id, nutzerId, {
			vorgang,
			imVorgang: (tx) => {
				const neu = holeRechnung(db, firmaId, id)!;
				archiviereXRechnung(db, tx, basis, neu, nutzerId);
			}
		});
	} catch (e) {
		if (e instanceof NichtBearbeitbarFehler) return { ok: false, fehler: [e.message] };
		throw e;
	}
}

/**
 * Beim Start: abgeschlossene E-Rechnungen ohne archiviertes XML nachziehen. Das betrifft
 * Abschlüsse aus der Zeit vor dem gemeinsamen Vorgang und Stornorechnungen, deren XML erst beim
 * ersten Abruf entsteht. Die Nummer bleibt immer dieselbe; vergeben wird hier nichts.
 * Liefert die Zahl der nachgezogenen Rechnungen; Fehler einzelner Rechnungen halten den Start nicht auf.
 */
export function setzeAbschluesseFort(db: DB, basis: string): number {
	const offen = db
		.select({ id: rechnungen.id, firmaId: rechnungen.firmaId })
		.from(rechnungen)
		.where(
			and(
				eq(rechnungen.eRechnung, true),
				isNotNull(rechnungen.nummer),
				isNull(rechnungen.xmlDateiId),
				ne(rechnungen.status, 'entwurf'),
				ne(rechnungen.quelle, 'import')
			)
		)
		.all();
	let anzahl = 0;
	for (const { id, firmaId } of offen) {
		if (!eRechnungAusstellbar(db, firmaId)) continue;
		try {
			db.transaction((tx) => {
				if (archiviereXRechnung(db, tx, basis, holeRechnung(db, firmaId, id)!, null)) anzahl++;
			});
		} catch (e) {
			console.error(`E-Rechnung zu Rechnung ${id} ließ sich nicht nachziehen:`, e);
		}
	}
	return anzahl;
}
