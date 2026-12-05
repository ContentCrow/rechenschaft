/**
 * Feld- und Referenzliste des Vollexports, erzeugt aus dem Schema (docs/ARCHIVFORMAT.md, Abschnitt
 * „Tabellen“). Ein Test vergleicht sie mit dem Dokument, damit Archivformat und Code nie
 * auseinanderlaufen.
 */
import type { DB } from './db/oeffnen';
import { NICHT_EXPORTIERT, TABELLEN } from './vollexport';

export const ANFANG = '<!-- tabellen:anfang (erzeugt, nicht von Hand ändern) -->';
export const ENDE = '<!-- tabellen:ende -->';

type Spalte = { name: string; type: string; notnull: number; pk: number };
type Verweis = { from: string; table: string; to: string };

export function feldliste(db: DB): string {
	const c = db.$client;
	const zeilen: string[] = [];
	for (const t of TABELLEN) {
		const spalten = c.prepare(`PRAGMA table_info("${t.name}")`).all() as Spalte[];
		const verweise = new Map(
			(c.prepare(`PRAGMA foreign_key_list("${t.name}")`).all() as Verweis[]).map((v) => [
				v.from,
				`${v.table}.${v.to}`
			])
		);
		zeilen.push(`### ${t.name}`, '', `Auswahl: \`${t.filter.replace(/\?/g, 'Firma')}\``, '');
		zeilen.push('| Spalte | Typ | Pflicht | Verweis |', '| --- | --- | --- | --- |');
		for (const s of spalten) {
			if (t.name === 'dateien' && s.name === 'pfad') continue; // ersetzt durch „datei“
			zeilen.push(
				`| ${s.name}${s.pk ? ' (Schlüssel)' : ''} | ${s.type || '–'} | ${s.notnull || s.pk ? 'ja' : ''} | ${verweise.get(s.name) ?? ''} |`
			);
		}
		if (t.name === 'dateien')
			zeilen.push('| datei | TEXT | ja | Pfad der Datei im Export (statt des internen Pfads) |');
		zeilen.push('');
	}
	zeilen.push('### Nicht exportiert', '', NICHT_EXPORTIERT.map((t) => `\`${t}\``).join(', '), '');
	return [ANFANG, '', ...zeilen, ENDE].join('\n');
}
