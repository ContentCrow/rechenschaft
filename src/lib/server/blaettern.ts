import { sortierungAus, sortiere, type Spalten } from '#lib/domain/listen.js';
import { mitQuery } from '#lib/domain/query.js';
/**
 * Vorher/Weiter in Einzelansichten. Die Reihenfolge entspricht der Liste, aus der man kam –
 * Filter und Suche werden als Query-String mitgeführt.
 */
export function nachbarn(
	liste: { id: number }[],
	id: number,
	pfad: (id: number) => string,
	query: URLSearchParams
) {
	const i = liste.findIndex((x) => x.id === id);
	const q = query.toString();
	const url = (x: { id: number } | undefined) => (x ? `${pfad(x.id)}${q ? `?${q}` : ''}` : null);
	return {
		vorher: i > 0 ? url(liste[i - 1]) : null,
		nachher: i >= 0 && i < liste.length - 1 ? url(liste[i + 1]) : null,
		position: i >= 0 ? i + 1 : null,
		gesamt: liste.length,
		/** Für den Zurück-Link zur Liste: `resolve(`kunden${query}`)` (ohne Filter nur „?“). */
		query: mitQuery(query, {})
	};
}

export type Nachbarn = ReturnType<typeof nachbarn>;

/** Wie nachbarn(), aber in der Sortierung aus der URL (?sort=…&richtung=…). */
export function nachbarnSortiert<T extends { id: number }>(
	liste: T[],
	spalten: Spalten<T>,
	id: number,
	pfad: (id: number) => string,
	query: URLSearchParams
) {
	const { sort, richtung } = sortierungAus(query);
	return nachbarn(sortiere(liste, spalten, sort, richtung), id, pfad, query);
}
