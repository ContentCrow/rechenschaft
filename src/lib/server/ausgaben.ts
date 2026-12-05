import { and, desc, eq, isNotNull, isNull, like, or, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { ausgaben } from './db/schema';
import type { AusgabeWerte } from '#lib/domain/ausgabe.js';
import { naechsteNummerVorschau, vergibNummer, zieheZaehlerNach } from './nummern';
import { belegAnzahl, loescheAlleBelege, speichereBelege, type BelegEingang } from './belege';
import { protokolliere } from './aktivitaeten';
import { heuteIso } from '#lib/domain/datum.js';

export type AusgabenFilter = 'alle' | 'offen' | 'bezahlt';

export function listeAusgaben(
	db: DB,
	firmaId: number,
	opts: { filter?: AusgabenFilter; jahr?: number | null; suche?: string } = {}
) {
	const bedingungen = [eq(ausgaben.firmaId, firmaId)];
	if (opts.filter === 'offen') bedingungen.push(isNull(ausgaben.zahlungsdatum));
	if (opts.filter === 'bezahlt') bedingungen.push(isNotNull(ausgaben.zahlungsdatum));
	if (opts.jahr)
		bedingungen.push(
			sql`substr(coalesce(${ausgaben.zahlungsdatum}, ${ausgaben.belegdatum}), 1, 4) = ${String(opts.jahr)}`
		);
	const q = opts.suche?.trim();
	if (q) {
		const m = `%${q}%`;
		bedingungen.push(
			or(
				like(ausgaben.nummer, m),
				like(ausgaben.empfaenger, m),
				like(ausgaben.beschreibung, m),
				like(ausgaben.bemerkung, m)
			)!
		);
	}
	const liste = db
		.select()
		.from(ausgaben)
		.where(and(...bedingungen))
		.orderBy(desc(ausgaben.belegdatum), desc(ausgaben.nummer))
		.all();
	const belege = belegAnzahl(
		db,
		firmaId,
		'ausgabe',
		liste.map((a) => a.id)
	);
	return liste.map((a) => ({ ...a, belege: belege.get(a.id) ?? 0 }));
}

/** Jahre, in denen es Ausgaben gibt (nach Zahlungs- bzw. Belegdatum), absteigend. */
export function ausgabenJahre(db: DB, firmaId: number): number[] {
	return db
		.selectDistinct({
			j: sql<string>`substr(coalesce(${ausgaben.zahlungsdatum}, ${ausgaben.belegdatum}), 1, 4)`
		})
		.from(ausgaben)
		.where(eq(ausgaben.firmaId, firmaId))
		.all()
		.map((r) => Number(r.j))
		.sort((a, b) => b - a);
}

export function holeAusgabe(db: DB, firmaId: number, id: number) {
	return db
		.select()
		.from(ausgaben)
		.where(and(eq(ausgaben.firmaId, firmaId), eq(ausgaben.id, id)))
		.get();
}

export function naechsteAusgabenNummer(db: DB, firmaId: number) {
	return naechsteNummerVorschau(db, firmaId, 'ausgabe');
}

export class NummerVergebenFehler extends Error {}

function pruefeNummer(
	tx: Parameters<Parameters<DB['transaction']>[0]>[0],
	firmaId: number,
	nummer: string,
	id: number | null
) {
	const konflikt = tx
		.select({ id: ausgaben.id })
		.from(ausgaben)
		.where(and(eq(ausgaben.firmaId, firmaId), eq(ausgaben.nummer, nummer)))
		.get();
	if (konflikt && konflikt.id !== id)
		throw new NummerVergebenFehler(`Beleg-Nr. ${nummer} ist bereits vergeben.`);
}

/**
 * Legt an (id = null) oder aktualisiert. Bei neuen Ausgaben wird die Nummer aus dem
 * Nummernkreis verbraucht, wenn der Vorschlag unverändert übernommen wurde.
 */
export function speichereAusgabe(
	db: DB,
	basis: string,
	firmaId: number,
	id: number | null,
	w: AusgabeWerte,
	belege: BelegEingang[],
	nutzerId: number | null,
	quelle: 'neu' | 'import' = 'neu'
) {
	return db.transaction((tx) => {
		let nummer = w.nummer;
		if (id === null && nummer === naechsteNummerVorschau(db, firmaId, 'ausgabe', w.belegdatum))
			nummer = vergibNummer(tx, firmaId, 'ausgabe', w.belegdatum);
		pruefeNummer(tx, firmaId, nummer, id);
		const werte = { ...w, nummer };
		const gespeichert =
			id === null
				? tx
						.insert(ausgaben)
						.values({ ...werte, firmaId, quelle })
						.returning()
						.get()
				: tx
						.update(ausgaben)
						.set({ ...werte, geaendertAm: new Date() })
						.where(and(eq(ausgaben.firmaId, firmaId), eq(ausgaben.id, id)))
						.returning()
						.get();
		zieheZaehlerNach(tx, firmaId, 'ausgabe', nummer);
		const b = speichereBelege(
			tx,
			basis,
			firmaId,
			'ausgabe',
			gespeichert.id,
			belege,
			[
				gespeichert.nummer,
				gespeichert.empfaenger || gespeichert.beschreibung,
				gespeichert.belegdatum
			]
				.filter(Boolean)
				.join('_')
		);
		if (b.gespeichert.length)
			protokolliere(tx, {
				firmaId,
				bezugTyp: 'ausgabe',
				bezugId: gespeichert.id,
				text: `${b.gespeichert.length} Beleg(e) hinzugefügt: ${b.gespeichert.join(', ')}`,
				nutzerId
			});
		return { ...gespeichert, doppelteBelege: b.doppelt };
	});
}

export function loescheAusgabe(db: DB, basis: string, firmaId: number, id: number) {
	const dateienEntfernen = db.transaction((tx) => {
		const entfernen = loescheAlleBelege(tx, basis, firmaId, 'ausgabe', id);
		tx.delete(ausgaben)
			.where(and(eq(ausgaben.firmaId, firmaId), eq(ausgaben.id, id)))
			.run();
		return entfernen;
	});
	dateienEntfernen();
}

export function summeAusgaben(liste: { betragBruttoCent: number }[]) {
	return liste.reduce((s, a) => s + a.betragBruttoCent, 0);
}

/** Liste so, wie sie die Listenansicht mit ihren URL-Filtern zeigt (auch fürs Blättern). */
export function ausgabenAusUrl(db: DB, firmaId: number, url: URL) {
	const s = url.searchParams.get('status');
	const filter: AusgabenFilter = s === 'offen' || s === 'bezahlt' ? s : 'alle';
	const jahr = Number(url.searchParams.get('jahr')) || null;
	const suche = url.searchParams.get('q') ?? '';
	return { filter, jahr, suche, liste: listeAusgaben(db, firmaId, { filter, jahr, suche }) };
}

/** Offene Ausgabe mit heutigem Datum als bezahlt markieren (bereits bezahlte bleiben unverändert). */
export function markiereBezahlt(db: DB, firmaId: number, id: number, datum = heuteIso()) {
	const a = holeAusgabe(db, firmaId, id);
	if (!a) throw new Error('Ausgabe nicht gefunden.');
	if (a.zahlungsdatum)
		throw new Error(`bereits am ${a.zahlungsdatum.split('-').reverse().join('.')} bezahlt`);
	db.update(ausgaben)
		.set({ zahlungsdatum: datum, geaendertAm: new Date() })
		.where(and(eq(ausgaben.firmaId, firmaId), eq(ausgaben.id, id)))
		.run();
}
