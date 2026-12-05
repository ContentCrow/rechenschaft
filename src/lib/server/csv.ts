/**
 * CSV nach RFC 4180 mit Semikolon (öffnet in deutschem Excel direkt), UTF-8 mit BOM.
 * Damit leere Texte und NULL unterscheidbar bleiben:
 *   leeres Feld ohne Anführungszeichen  →  NULL
 *   ""                                    →  leerer Text
 */
export type CsvWert = string | number | null;

const zelle = (v: CsvWert) => {
	if (v === null || v === undefined) return '';
	const s = String(v);
	if (s === '' || /[;"\r\n]/.test(s) || /^\s|\s$/.test(s)) return `"${s.replace(/"/g, '""')}"`;
	return s;
};

export function schreibeCsv(kopf: string[], zeilen: CsvWert[][]): string {
	return (
		'﻿' +
		[kopf.map(zelle), ...zeilen.map((z) => z.map(zelle))].map((z) => z.join(';')).join('\r\n') +
		'\r\n'
	);
}

/** Liest CSV; liefert Kopf und Zeilen (Werte als Text oder null). */
export function leseCsv(text: string): { kopf: string[]; zeilen: (string | null)[][] } {
	let s = text.replace(/^\uFEFF/, '');
	if (!s.endsWith('\n')) s += '\r\n';
	const zeilen: (string | null)[][] = [];
	let zeile: (string | null)[] = [];
	let i = 0;
	while (i < s.length) {
		let wert: string | null;
		if (s[i] === '"') {
			let ende = i + 1;
			let teile = '';
			for (;;) {
				const q = s.indexOf('"', ende);
				if (q < 0) throw new Error('CSV: Anführungszeichen nicht geschlossen');
				teile += s.slice(ende, q);
				if (s[q + 1] === '"') {
					teile += '"';
					ende = q + 2;
				} else {
					i = q + 1;
					break;
				}
			}
			wert = teile;
		} else {
			let ende = i;
			while (ende < s.length && s[ende] !== ';' && s[ende] !== '\n' && s[ende] !== '\r') ende++;
			const roh = s.slice(i, ende);
			wert = roh === '' ? null : roh;
			i = ende;
		}
		zeile.push(wert);
		if (s[i] === ';') i++;
		else {
			if (s[i] === '\r') i++;
			if (s[i] === '\n') i++;
			if (!(zeile.length === 1 && zeile[0] === null)) zeilen.push(zeile);
			zeile = [];
		}
	}
	const [kopf, ...rest] = zeilen;
	return { kopf: (kopf ?? []).map((k) => k ?? ''), zeilen: rest };
}
