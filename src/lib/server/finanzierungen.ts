import { and, desc, eq, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { finanzierungen } from './db/schema';
import { FINANZIERUNGSARTEN, type FinanzierungWerte } from '#lib/domain/euer.js';
import { sucheIn } from '#lib/domain/listen.js';
import { formatDatum } from '#lib/domain/datum.js';
import { formatBetrag } from '#lib/domain/geld.js';
import { belegAnzahl, loescheAlleBelege, speichereBelege, type BelegEingang } from './belege';
import { protokolliere } from './aktivitaeten';

export function listeFinanzierungen(db: DB, firmaId: number, jahr: number | null = null) {
	const bedingungen = [eq(finanzierungen.firmaId, firmaId)];
	if (jahr) bedingungen.push(sql`substr(${finanzierungen.datum}, 1, 4) = ${String(jahr)}`);
	const liste = db
		.select()
		.from(finanzierungen)
		.where(and(...bedingungen))
		.orderBy(desc(finanzierungen.datum), desc(finanzierungen.id))
		.all();
	const belege = belegAnzahl(
		db,
		firmaId,
		'finanzierung',
		liste.map((f) => f.id)
	);
	return liste.map((f) => ({ ...f, belege: belege.get(f.id) ?? 0 }));
}

/** Liste wie in der Finanzierungsansicht (Jahr, Suche). */
export function finanzierungenAusUrl(db: DB, firmaId: number, url: URL) {
	const jahr = Number(url.searchParams.get('jahr')) || null;
	return sucheIn(listeFinanzierungen(db, firmaId, jahr), url.searchParams.get('q') ?? '', (f) => [
		formatDatum(f.datum),
		FINANZIERUNGSARTEN[f.art].titel,
		f.beschreibung,
		formatBetrag(f.betragCent)
	]);
}

export function finanzierungsJahre(db: DB, firmaId: number): number[] {
	return db
		.selectDistinct({ j: sql<string>`substr(${finanzierungen.datum}, 1, 4)` })
		.from(finanzierungen)
		.where(eq(finanzierungen.firmaId, firmaId))
		.all()
		.map((r) => Number(r.j))
		.sort((a, b) => b - a);
}

export function holeFinanzierung(db: DB, firmaId: number, id: number) {
	return db
		.select()
		.from(finanzierungen)
		.where(and(eq(finanzierungen.firmaId, firmaId), eq(finanzierungen.id, id)))
		.get();
}

export function speichereFinanzierung(
	db: DB,
	basis: string,
	firmaId: number,
	id: number | null,
	w: FinanzierungWerte,
	belege: BelegEingang[],
	nutzerId: number | null,
	quelle: 'neu' | 'import' = 'neu'
) {
	return db.transaction((tx) => {
		const gespeichert =
			id === null
				? tx
						.insert(finanzierungen)
						.values({ ...w, firmaId, quelle })
						.returning()
						.get()
				: tx
						.update(finanzierungen)
						.set({ ...w, geaendertAm: new Date() })
						.where(and(eq(finanzierungen.firmaId, firmaId), eq(finanzierungen.id, id)))
						.returning()
						.get();
		const b = speichereBelege(
			tx,
			basis,
			firmaId,
			'finanzierung',
			gespeichert.id,
			belege,
			`${gespeichert.datum}_${FINANZIERUNGSARTEN[gespeichert.art].titel}`
		);
		if (b.gespeichert.length)
			protokolliere(tx, {
				firmaId,
				bezugTyp: 'finanzierung',
				bezugId: gespeichert.id,
				text: `${b.gespeichert.length} Beleg(e) hinzugefügt: ${b.gespeichert.join(', ')}`,
				nutzerId
			});
		return { ...gespeichert, doppelteBelege: b.doppelt };
	});
}

export function loescheFinanzierung(db: DB, basis: string, firmaId: number, id: number) {
	db.transaction((tx) => {
		const entfernen = loescheAlleBelege(tx, basis, firmaId, 'finanzierung', id);
		tx.delete(finanzierungen)
			.where(and(eq(finanzierungen.firmaId, firmaId), eq(finanzierungen.id, id)))
			.run();
		return entfernen;
	})();
}
