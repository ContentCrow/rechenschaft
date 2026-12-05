import type { DB } from './db/oeffnen';
import { euerBericht } from './euer';
import { EUER_ZEILEN, anzeigeWert } from '#lib/domain/euerZeilen.js';
import { formatDatum } from '#lib/domain/datum.js';
import { formatKurs } from '#lib/domain/euer.js';

export const csvZahl = (cent: number) => (cent / 100).toFixed(2).replace('.', ',');
const csvZelle = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
/** Semikolon, Dezimalkomma, UTF-8 mit BOM – so öffnet Excel die Datei korrekt. */
export const alsCsv = (z: string[][]) =>
	'\ufeff' + z.map((r) => r.map(csvZelle).join(';')).join('\r\n') + '\r\n';
const zahl = csvZahl;

/** EÜR eines Jahres als CSV – für Excel/WISO-Abgleich und den Belege-Export. */
export function euerCsv(db: DB, firmaId: number, jahr: number): string {
	const b = euerBericht(db, firmaId, jahr);
	const z: string[][] = [];
	const fremd = b.fremd && b.kurs;
	z.push([`EÜR ${jahr}`, 'EUR', ...(fremd ? [b.waehrung] : [])]);
	for (const e of EUER_ZEILEN) {
		if (!e.feld) z.push([e.text.toUpperCase()]);
		else
			z.push([
				e.text,
				zahl(anzeigeWert(e.feld, b.ergebnis[e.feld])),
				...(fremd ? [zahl(anzeigeWert(e.feld, b.fremd![e.feld as string]))] : [])
			]);
	}
	if (fremd)
		z.push([
			`Jahresmittelkurs: 1 EUR = ${formatKurs(b.kurs!.kursE8)} ${b.waehrung}`,
			b.kurs!.quelle
		]);
	z.push([]);
	z.push(['EINNAHMEN', 'Datum', 'Rechnung', 'Kunde', 'Betrag', 'Hinweis']);
	for (const e of b.einnahmen)
		z.push([
			'',
			formatDatum(e.datum),
			e.nummer ?? '',
			e.kunde,
			zahl(e.betragCent),
			e.geschaetzt ? 'Datum vorläufig' : ''
		]);
	z.push([]);
	z.push([
		'AUSGABEN',
		'Bezahlt',
		'Beleg-Nr.',
		'Empfänger',
		'Beschreibung',
		'Brutto',
		'Netto',
		'USt %',
		'Bemerkung'
	]);
	for (const a of b.ausgaben)
		z.push([
			'',
			formatDatum(a.zahlungsdatum),
			a.nummer,
			a.empfaenger,
			a.beschreibung,
			zahl(a.betragBruttoCent),
			zahl(a.betragNettoCent),
			String(a.steuersatzHundertstel / 100).replace('.', ','),
			a.bemerkung
		]);
	z.push([]);
	z.push([
		'ANLAGEN',
		'Angeschafft',
		'Bezeichnung',
		'Methode',
		'Anschaffungskosten',
		'Restwert 01.01.',
		'AfA',
		'Restwert 31.12.'
	]);
	for (const a of b.anlagenverzeichnis)
		z.push([
			'',
			formatDatum(a.anschaffungsdatum),
			a.bezeichnung,
			a.methode,
			zahl(a.anschaffungskostenCent),
			zahl(a.restwertAnfangCent),
			zahl(a.afaCent),
			zahl(a.restwertEndeCent)
		]);
	z.push([]);
	z.push(['FINANZIERUNG', 'Datum', 'Art', 'Beschreibung', 'Betrag']);
	for (const f of b.finanzierungen)
		z.push(['', formatDatum(f.datum), f.art, f.beschreibung, zahl(f.wirkungCent)]);
	return alsCsv(z);
}
