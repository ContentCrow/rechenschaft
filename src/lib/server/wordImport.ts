/**
 * Notizen und To-dos aus einem Word-Dokument (.docx) übernehmen.
 *
 * Erkennung (bewusst tolerant, Ergebnis wird vor dem Speichern in einer Vorschau korrigiert):
 * - Überschriften (Formatvorlagen „Überschrift n“/„Heading n“/„Titel“) und kurze, komplett fett
 *   gesetzte Absätze = Abschnitt; passt der Text zu einem Kunden (Name oder Kunden-Nr.), werden
 *   die folgenden Einträge diesem Kunden zugeordnet.
 * - Datum am Absatzanfang („12.03.2025:“, „12.3.25 –“, „2025-03-12“) = neue Notiz mit diesem Datum;
 *   folgende Absätze ohne Datum werden angehängt. Ein Abschnitt, der nur aus einem Datum besteht,
 *   setzt das Datum für die folgenden Absätze.
 * - Kontrollkästchen (☐ ☑ ☒, Word-Inhaltssteuerelement), „[ ]“/„[x]“, „To-do:“/„TODO“ = To-do.
 */
import { and, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { notizen, todos } from './db/schema';
import { leseZip, OFFICE_GRENZEN } from './zipLesen';
import { listeKunden } from './kunden';
import { kundenName } from '#lib/domain/kunde.js';
import { istIsoDatum } from '#lib/domain/datum.js';

export interface Absatz {
	text: string;
	ueberschrift: boolean;
	liste: boolean;
	checkbox: 'offen' | 'erledigt' | null;
}

const ENTITAETEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** Ungültige Zeichennummern (beschädigte Datei) werden zum Ersatzzeichen statt zum Fehler */
const zeichen = (n: number) => (n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '\ufffd');
const entschluesseln = (s: string) =>
	s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
		e[0] === '#'
			? zeichen(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
			: (ENTITAETEN[e] ?? m)
	);

/** Absätze aus word/document.xml lesen (Text, Überschrift, Liste, Kontrollkästchen). */
export function leseDocx(datei: Buffer): Absatz[] {
	const doc = leseZip(datei, OFFICE_GRENZEN).find((d) => d.name === 'word/document.xml');
	if (!doc) throw new Error('Keine Word-Datei (.docx) – word/document.xml fehlt.');
	const xml = doc.inhalt().toString('utf8');
	const absaetze: Absatz[] = [];
	for (const m of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
		const p = m[0];
		const stil = /<w:pStyle w:val="([^"]+)"/.exec(p)?.[1] ?? '';
		let text = '';
		for (const t of p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g))
			text += t[1] !== undefined ? entschluesseln(t[1]) : t[0] === '<w:tab/>' ? '\t' : '\n';
		text = text.replace(/[ \t]+$/gm, '').trim();
		const checkboxWord = /<w14:checkbox>[\s\S]*?<w14:checked w14:val="(\d)"/.exec(p);
		let checkbox: Absatz['checkbox'] = checkboxWord
			? checkboxWord[1] === '1'
				? 'erledigt'
				: 'offen'
			: null;
		// Symbolzeichen des Kontrollkästchens aus dem Text entfernen
		if (checkboxWord) text = text.replace(/^[☐☑☒✓✔]\s*/, '');
		const runs = [...p.matchAll(/<w:r[ >][\s\S]*?<\/w:r>/g)]
			.map((r) => r[0])
			.filter((r) => /<w:t[ >]/.test(r));
		const ganzFett =
			runs.length > 0 && runs.every((r) => /<w:b\/>|<w:b w:val="(1|true)"\/>/.test(r));
		const ueberschrift =
			/^(heading|berschrift|überschrift|title|titel)\d*$/i.test(stil) ||
			(ganzFett && text.length > 0 && text.length <= 80 && !/[.:]$/.test(text));
		if (!text && !checkbox) continue;
		if (!checkbox) {
			const markiert = /^(?:[☐☑☒]|\[( |x|X)\])\s*/.exec(text);
			if (markiert) {
				checkbox = markiert[0].startsWith('☐') || markiert[1] === ' ' ? 'offen' : 'erledigt';
				text = text.slice(markiert[0].length);
			} else if (/^(to-?do|todo|aufgabe)\s*[:\-–]\s*/i.test(text)) {
				checkbox = 'offen';
				text = text.replace(/^(to-?do|todo|aufgabe)\s*[:\-–]\s*/i, '');
			}
		}
		absaetze.push({ text, ueberschrift, liste: /<w:numPr>/.test(p), checkbox });
	}
	return absaetze;
}

// ------------------------------------------------------------------ Zuordnung

const DATUM_ANFANG = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})\b|^\s*(\d{4})-(\d{2})-(\d{2})\b/;

/** Datum am Anfang erkennen; liefert ISO-Datum und den Rest ohne Datum/Trennzeichen. */
export function datumAmAnfang(text: string): { datum: string; rest: string } | null {
	const m = DATUM_ANFANG.exec(text);
	if (!m) return null;
	let iso: string;
	if (m[4]) iso = `${m[4]}-${m[5]}-${m[6]}`;
	else {
		const jahr = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
		iso = `${jahr}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
	}
	if (!istIsoDatum(iso)) return null;
	return {
		datum: iso,
		rest: text
			.slice(m[0].length)
			.replace(/^\s*[:\-–—,)]\s*/, '')
			.trim()
	};
}

const norm = (s: string) =>
	s
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();

/** Kunden-Nr. als eigene Zahl im Text; Sonderzeichen in der Nummer sind wörtlich gemeint */
const nummerMuster = (nummer: string) =>
	new RegExp(`(^|\\D)${nummer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\D|$)`);

export interface WordEintrag {
	typ: 'notiz' | 'todo' | 'ueberspringen';
	kundeId: number | null;
	abschnitt: string;
	datum: string | null;
	text: string;
	erledigt: boolean;
}

export function ordneZu(
	absaetze: Absatz[],
	kunden: { id: number; name: string; nummer: string }[]
): WordEintrag[] {
	const kundenNorm = kunden.map((k) => ({ ...k, n: norm(k.name) })).filter((k) => k.n.length >= 3);
	const findeKunde = (t: string) => {
		const n = norm(t);
		if (!n) return null;
		const nr = kunden.find((k) => nummerMuster(k.nummer).test(t));
		if (nr) return nr.id;
		const treffer = kundenNorm.filter((k) => n.includes(k.n) || (n.length >= 4 && k.n.includes(n)));
		// eindeutig oder längster Name gewinnt
		return treffer.sort((a, b) => b.n.length - a.n.length)[0]?.id ?? null;
	};
	const ergebnis: WordEintrag[] = [];
	let kundeId: number | null = null;
	let abschnitt = '';
	let datum: string | null = null;
	let aktuell: WordEintrag | null = null;

	for (const a of absaetze) {
		if (a.ueberschrift && !a.checkbox) {
			const d = datumAmAnfang(a.text);
			if (d && !d.rest) {
				// Überschrift ist nur ein Datum
				datum = d.datum;
				aktuell = null;
				continue;
			}
			const k = findeKunde(a.text);
			kundeId = k;
			abschnitt = a.text;
			datum = d?.datum ?? null;
			aktuell = null;
			continue;
		}
		if (a.checkbox) {
			ergebnis.push({
				typ: 'todo',
				kundeId,
				abschnitt,
				datum,
				text: a.text,
				erledigt: a.checkbox === 'erledigt'
			});
			continue;
		}
		const d = datumAmAnfang(a.text);
		if (d) {
			aktuell = { typ: 'notiz', kundeId, abschnitt, datum: d.datum, text: d.rest, erledigt: false };
			ergebnis.push(aktuell);
		} else if (aktuell) {
			aktuell.text = aktuell.text ? `${aktuell.text}\n${a.liste ? '• ' : ''}${a.text}` : a.text;
		} else {
			aktuell = {
				typ: 'notiz',
				kundeId,
				abschnitt,
				datum,
				text: (a.liste ? '• ' : '') + a.text,
				erledigt: false
			};
			ergebnis.push(aktuell);
		}
	}
	return ergebnis.filter((e) => e.text.trim());
}

export function analysiereWord(db: DB, firmaId: number, datei: Buffer) {
	const kunden = [
		...listeKunden(db, firmaId),
		...listeKunden(db, firmaId, { archiviert: true })
	].map((k) => ({
		id: k.id,
		name: kundenName(k),
		nummer: k.nummer
	}));
	const eintraege = ordneZu(leseDocx(datei), kunden);
	return {
		eintraege,
		kunden: kunden.sort((a, b) => a.name.localeCompare(b.name, 'de')),
		ohneKunde: eintraege.filter((e) => e.kundeId === null).length,
		ohneDatum: eintraege.filter((e) => e.typ === 'notiz' && !e.datum).length
	};
}

/** Übernahme der (in der Vorschau bearbeiteten) Einträge; Notizen ohne Datum bekommen `standardDatum`. */
export function importiereWord(
	db: DB,
	firmaId: number,
	eintraege: WordEintrag[],
	standardDatum: string
) {
	let n = 0;
	let t = 0;
	let ohneKunde = 0;
	db.transaction((tx) => {
		for (const e of eintraege) {
			const text = (e.text ?? '').trim();
			if (e.typ === 'ueberspringen' || !text) continue;
			const kundeId = Number.isInteger(e.kundeId) && (e.kundeId ?? 0) > 0 ? e.kundeId : null;
			const datum = e.datum && istIsoDatum(e.datum) ? e.datum : standardDatum;
			if (e.typ === 'todo') {
				const [titel, ...rest] = text.split('\n');
				tx.insert(todos)
					.values({
						firmaId,
						kundeId,
						titel: titel.slice(0, 200),
						beschreibung: rest.join('\n'),
						faelligAm: e.datum && istIsoDatum(e.datum) ? e.datum : null,
						status: e.erledigt ? 'erledigt' : 'offen',
						erledigtAm: e.erledigt ? new Date() : null,
						quelle: 'import'
					})
					.run();
				t++;
			} else if (kundeId === null) {
				ohneKunde++; // Notizen hängen immer an einem Kunden – sonst wären sie unsichtbar
			} else {
				// Doppelimport vermeiden: gleiche Notiz (Kunde, Datum, Text) nur einmal
				const vorhanden = tx
					.select({ id: notizen.id })
					.from(notizen)
					.where(
						and(eq(notizen.firmaId, firmaId), eq(notizen.datum, datum), eq(notizen.text, text))
					)
					.all().length;
				if (vorhanden) continue;
				tx.insert(notizen).values({ firmaId, kundeId, datum, text, quelle: 'import' }).run();
				n++;
			}
		}
	});
	return { notizen: n, todos: t, ohneKunde };
}
