import { and, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { nummernkreise } from './db/schema';
import { formatNummer, vergebeNummer } from '#lib/domain/nummernkreis.js';
import { heuteIso } from '#lib/domain/datum.js';

type Typ = 'rechnung' | 'kunde' | 'artikel' | 'ausgabe' | 'angebot';
type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];

function kreis(db: DB | Tx, firmaId: number, typ: Typ) {
	const k = db
		.select()
		.from(nummernkreise)
		.where(and(eq(nummernkreise.firmaId, firmaId), eq(nummernkreise.dokumenttyp, typ)))
		.get();
	if (!k) throw new Error(`Nummernkreis ${typ} fehlt`);
	return k;
}

/** Vorschau der nächsten Nummer, ohne sie zu verbrauchen. */
export function naechsteNummerVorschau(db: DB, firmaId: number, typ: Typ, datum = heuteIso()) {
	const k = kreis(db, firmaId, typ);
	const { laufendeNr } = vergebeNummer(k, datum);
	return formatNummer(k, laufendeNr, datum);
}

/** Verbraucht die nächste Nummer – nur innerhalb einer Transaktion aufrufen. */
export function vergibNummer(tx: Tx, firmaId: number, typ: Typ, datum: string) {
	const k = kreis(tx, firmaId, typ);
	const { laufendeNr, neuerStand } = vergebeNummer(k, datum);
	tx.update(nummernkreise).set(neuerStand).where(eq(nummernkreise.id, k.id)).run();
	return formatNummer(k, laufendeNr, datum);
}

/**
 * Bei manuell vergebenen rein numerischen Nummern (Kunden/Artikel, Import) den Zähler nachziehen,
 * damit die nächste Vorschau nicht kollidiert.
 */
export function zieheZaehlerNach(tx: Tx, firmaId: number, typ: Typ, nummer: string) {
	if (!/^\d+$/.test(nummer)) return;
	const k = kreis(tx, firmaId, typ);
	const n = Number(nummer);
	if (n >= k.naechsteNr)
		tx.update(nummernkreise)
			.set({ naechsteNr: n + 1 })
			.where(eq(nummernkreise.id, k.id))
			.run();
}
