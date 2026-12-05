/**
 * Einfache Textformatierung für Positionsbeschreibungen (an Markdown angelehnt, ohne HTML):
 *   * Punkt  /  - Punkt  /  • Punkt   → Aufzählung
 *   1. Punkt  /  1) Punkt             → nummerierte Liste
 *   **fett**   *kursiv*   _kursiv_
 *   Leerzeile                         → neuer Absatz
 * Optional (Notizen): Links – https://…, www.…, E-Mail-Adressen und [Text](https://…).
 * Für die E-Rechnung wird der Text mit `alsKlartext` wieder zu reinem Text.
 */

export interface Inline {
	text: string;
	fett?: boolean;
	kursiv?: boolean;
	/** Nur bei `mitLinks`: Ziel eines Links (nur http(s) und mailto). */
	href?: string;
}

export type Block =
	| { art: 'absatz'; zeilen: Inline[][] }
	| { art: 'liste'; geordnet: boolean; start: number; punkte: Inline[][] };

const AUFZAEHLUNG = /^\s*[*\-•]\s+(.*)$/;
const NUMMERIERT = /^\s*(\d{1,3})[.)]\s+(.*)$/;

export function inline(text: string): Inline[] {
	const teile: Inline[] = [];
	const muster =
		/\*\*(.+?)\*\*|\*(?=\S)(.+?)(?<=\S)\*|(?<![\p{L}\p{N}])_(?=\S)(.+?)(?<=\S)_(?![\p{L}\p{N}])/gu;
	let letzter = 0;
	for (const m of text.matchAll(muster)) {
		if (m.index! > letzter) teile.push({ text: text.slice(letzter, m.index) });
		if (m[1] !== undefined) teile.push({ text: m[1], fett: true });
		else teile.push({ text: (m[2] ?? m[3])!, kursiv: true });
		letzter = m.index! + m[0].length;
	}
	if (letzter < text.length) teile.push({ text: text.slice(letzter) });
	return teile.length ? teile : [{ text: '' }];
}

const LINK =
	/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|\b(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;
const SATZZEICHEN_AM_ENDE = /[.,;:!?'"*_\]]+$|\)+$/;

/** Wie `inline`, erkennt zusätzlich Links (Formatierung gilt nur außerhalb von Links). */
export function inlineMitLinks(text: string): Inline[] {
	const teile: Inline[] = [];
	const formatiert = (t: string) => (t ? inline(t).filter((x) => x.text) : []);
	let letzter = 0;
	for (const m of text.matchAll(LINK)) {
		let ende = m.index! + m[0].length;
		let anzeige: string;
		let href: string;
		if (m[1] !== undefined) {
			anzeige = m[1];
			href = m[2];
		} else if (m[3] !== undefined) {
			let url = m[3];
			// Satzzeichen am Ende gehören nicht zum Link; „)“ nur, wenn keine „(“ im Link steht
			for (let rest = SATZZEICHEN_AM_ENDE.exec(url); rest; rest = SATZZEICHEN_AM_ENDE.exec(url)) {
				if (rest[0].startsWith(')') && url.includes('(')) break;
				url = url.slice(0, -rest[0].length);
				ende -= rest[0].length;
			}
			if (!url || url === 'www.') continue;
			anzeige = url;
			href = url.startsWith('www.') ? `https://${url}` : url;
		} else {
			anzeige = m[4];
			href = `mailto:${m[4]}`;
		}
		teile.push(...formatiert(text.slice(letzter, m.index)));
		teile.push({ text: anzeige, href });
		letzter = ende;
	}
	teile.push(...formatiert(text.slice(letzter)));
	return teile.length ? teile : [{ text: '' }];
}

export function bloecke(text: string, mitLinks = false): Block[] {
	const zerlege = mitLinks ? inlineMitLinks : inline;
	const ergebnis: Block[] = [];
	let aktuell: Block | null = null;
	for (const roh of text.replace(/\r\n?/g, '\n').split('\n')) {
		const zeile = roh.trimEnd();
		if (zeile.trim() === '') {
			aktuell = null;
			continue;
		}
		const a = AUFZAEHLUNG.exec(zeile);
		const n = a ? null : NUMMERIERT.exec(zeile);
		if (a || n) {
			const geordnet = Boolean(n);
			if (!aktuell || aktuell.art !== 'liste' || aktuell.geordnet !== geordnet) {
				aktuell = { art: 'liste', geordnet, start: n ? Number(n[1]) : 1, punkte: [] };
				ergebnis.push(aktuell);
			}
			aktuell.punkte.push(zerlege(a ? a[1] : n![2]));
		} else {
			if (!aktuell || aktuell.art !== 'absatz') {
				aktuell = { art: 'absatz', zeilen: [] };
				ergebnis.push(aktuell);
			}
			aktuell.zeilen.push(zerlege(zeile.trim()));
		}
	}
	return ergebnis;
}

/** Formatierungszeichen entfernen – für E-Rechnung (XML kennt nur reinen Text). */
export function alsKlartext(text: string): string {
	return bloecke(text)
		.map((b) =>
			b.art === 'absatz'
				? b.zeilen.map((z) => z.map((i) => i.text).join('')).join('\n')
				: b.punkte
						.map(
							(p, i) => `${b.geordnet ? `${b.start + i}.` : '-'} ${p.map((x) => x.text).join('')}`
						)
						.join('\n')
		)
		.join('\n\n');
}
