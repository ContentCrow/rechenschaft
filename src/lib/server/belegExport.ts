/**
 * Belege-Export eines Jahres als ZIP mit lesbarer Struktur:
 *
 *   Belege_2025/
 *     EUER_2025.xlsx / .csv  – Gewinn-/Cash-Flow-Rechnung und Einzelaufstellungen
 *     Verzeichnis.csv        – jede Datei mit Prüfsumme; fehlende Belege sind aufgeführt
 *     Ausgaben/001_Netcup_Webhosting 3000 12 Monate.pdf
 *     Rechnungen/0041_Kundenname.pdf (bei E-Rechnungen dazu 0041_Kundenname.xml)
 *     Anlagen/AN3_2025-10-15_Notebook.pdf
 *     Finanzierungen/FI7_2025-02-03_Privatentnahme.pdf
 *
 * Zuordnung zum Jahr: alles, was in der EÜR und im DATEV-Stapel des Jahres gebucht ist (nach
 * Zahlungsdatum), dazu die Rechnungen und Anlagen mit Rechnungs- bzw. Anschaffungsdatum im Jahr und
 * offene Ausgaben nach Belegdatum. Eine Rechnung aus dem Dezember, die im Januar bezahlt wurde, liegt
 * deshalb in beiden Jahren.
 *
 * Nummern wie im DATEV-Stapel (Belegfeld 1): Rechnungs- bzw. Ausgabennummer, AN<id>, FI<id>.
 * Die gespeicherten Dateien bleiben unverändert – der Export kopiert nur.
 */
import { and, asc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { existsSync } from 'node:fs';
import type { DB } from './db/oeffnen';
import { anlagen, ausgaben, dateien, finanzierungen, rechnungen, zahlungen } from './db/schema';
import { leseDatei, pfadInAblage } from './dateien';
import { listeRechnungen } from './rechnungen';
import { alsCsv, csvZahl, euerCsv } from './euerCsv';
import { erzeugeZip, type ZipEintrag } from './zip';
import { endung, sichererName } from './dateiname';
export { endung, sichererName } from './dateiname';
import { euerXlsx } from './euerXlsx';
import { formatDatum } from '#lib/domain/datum.js';
import { FINANZIERUNGSARTEN, vorzeichenBetrag, type FinanzierungsArt } from '#lib/domain/euer.js';

export type BelegTyp = 'rechnung' | 'ausgabe' | 'anlage' | 'finanzierung';

/** Ein Geschäftsvorfall des Jahres mit seinen Dateien (leer = Beleg fehlt) */
export interface BelegPosten {
	typ: BelegTyp;
	id: number;
	/** Bezeichnung im Verzeichnis, z. B. „Stornorechnung“ */
	bereich: string;
	/** Nummer wie in Belegfeld 1 des DATEV-Stapels */
	nr: string;
	datum: string;
	/** Zahlungsdatum(en) oder Status */
	bezahlt: string;
	text: string;
	betragCent: number;
	/** Dateiname ohne Endung */
	name: string;
	dateien: { id: number; pfad: string }[];
	/** Warum die Datei fehlt */
	grund: string;
	/** Das PDF einer eigenen Rechnung lässt sich noch erzeugen */
	erzeugbar: boolean;
	/** Besonderheit für das Verzeichnis, z. B. Zahlung in einem anderen Jahr */
	hinweis: string;
}

const ORDNER: Record<BelegTyp, string> = {
	ausgabe: 'Ausgaben',
	rechnung: 'Rechnungen',
	anlage: 'Anlagen',
	finanzierung: 'Finanzierungen'
};

/** Nummern für Vorfälle ohne eigene Nummer – im DATEV-Stapel, im Verzeichnis und im Dateinamen gleich */
export const anlagenNummer = (id: number) => `AN${id}`;
export const finanzierungsNummer = (id: number) => `FI${id}`;

const imJahr = (spalte: unknown, jahr: number) => sql`substr(${spalte}, 1, 4) = ${String(jahr)}`;

/** Alle Geschäftsvorfälle eines Jahres mit ihren Belegen */
export function belegPosten(db: DB, firmaId: number, jahr: number): BelegPosten[] {
	const posten: BelegPosten[] = [];
	const dateiZu = (id: number | null) =>
		id
			? db
					.select({ id: dateien.id, pfad: dateien.pfad })
					.from(dateien)
					.where(eq(dateien.id, id))
					.all()
			: [];
	const belegeVon = (typ: 'ausgabe' | 'anlage' | 'finanzierung', id: number) =>
		db
			.select({ id: dateien.id, pfad: dateien.pfad })
			.from(dateien)
			.where(
				and(
					eq(dateien.firmaId, firmaId),
					eq(dateien.besitzerTyp, typ),
					eq(dateien.besitzerId, id),
					eq(dateien.art, 'beleg')
				)
			)
			.orderBy(asc(dateien.id))
			.all();
	const ohne = { grund: 'kein Beleg hinterlegt', erzeugbar: false, hinweis: '' };

	// Ausgaben: nach Zahlungsjahr; noch offene nach Belegjahr
	for (const a of db
		.select()
		.from(ausgaben)
		.where(
			and(
				eq(ausgaben.firmaId, firmaId),
				or(
					and(isNotNull(ausgaben.zahlungsdatum), imJahr(ausgaben.zahlungsdatum, jahr)),
					and(isNull(ausgaben.zahlungsdatum), imJahr(ausgaben.belegdatum, jahr))
				)
			)
		)
		.orderBy(asc(ausgaben.nummer))
		.all())
		posten.push({
			...ohne,
			typ: 'ausgabe',
			id: a.id,
			bereich: 'Ausgabe',
			nr: a.nummer,
			datum: a.belegdatum,
			bezahlt: a.zahlungsdatum ? formatDatum(a.zahlungsdatum) : 'offen',
			text: [a.empfaenger, a.beschreibung].filter(Boolean).join(' – '),
			betragCent: a.betragBruttoCent,
			name: [a.nummer, a.empfaenger, a.beschreibung].filter(Boolean).join('_'),
			dateien: belegeVon('ausgabe', a.id)
		});

	// Rechnungen (abgeschlossen, inkl. Storno): Rechnungsdatum im Jahr oder im Jahr bezahlt
	const zahlungsdaten = new Map<number, string[]>();
	for (const z of db
		.select({ id: zahlungen.rechnungId, datum: zahlungen.datum })
		.from(zahlungen)
		.innerJoin(rechnungen, eq(rechnungen.id, zahlungen.rechnungId))
		.where(eq(rechnungen.firmaId, firmaId))
		.orderBy(asc(zahlungen.datum), asc(zahlungen.id))
		.all())
		zahlungsdaten.set(z.id, [...(zahlungsdaten.get(z.id) ?? []), z.datum]);
	for (const r of listeRechnungen(db, firmaId)
		.filter((r) => r.nummer)
		.sort((a, b) => (a.nummer! < b.nummer! ? -1 : 1))) {
		const daten = zahlungsdaten.get(r.id) ?? [];
		const ausDemJahr = r.rechnungsdatum.startsWith(`${jahr}-`);
		const bezahltImJahr = daten.some((d) => d.startsWith(`${jahr}-`));
		if (!ausDemJahr && !bezahltImJahr) continue;
		const importiert = r.quelle === 'import';
		const pdf = dateiZu(importiert ? (r.originalPdfDateiId ?? r.pdfDateiId) : r.pdfDateiId);
		const andere = daten.filter((d) => !d.startsWith(`${jahr}-`));
		posten.push({
			typ: 'rechnung',
			id: r.id,
			bereich: r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung',
			nr: r.nummer!,
			datum: r.rechnungsdatum,
			bezahlt: daten.length ? daten.map(formatDatum).join(', ') : r.status,
			text: r.kundeName,
			betragCent: r.summeBruttoCent,
			name: `${r.nummer}_${r.kundeName}`,
			// Ohne PDF bleibt der Posten offen, auch wenn das XML schon da ist
			dateien: pdf.length ? [...pdf, ...dateiZu(r.xmlDateiId)] : [],
			grund: importiert ? 'Original-PDF nicht importiert' : 'PDF noch nicht erzeugt',
			erzeugbar: !importiert,
			hinweis: !ausDemJahr
				? `Rechnung aus ${r.rechnungsdatum.slice(0, 4)}, Zahlung ${jahr}`
				: andere.length
					? 'Zahlung (teilweise) in einem anderen Jahr'
					: ''
		});
	}

	// Anlagen: angeschafft oder bezahlt im Jahr (gebucht wird nach Zahlung)
	for (const x of db
		.select()
		.from(anlagen)
		.where(
			and(
				eq(anlagen.firmaId, firmaId),
				or(imJahr(anlagen.anschaffungsdatum, jahr), imJahr(anlagen.zahlungsdatum, jahr))
			)
		)
		.orderBy(asc(anlagen.anschaffungsdatum), asc(anlagen.id))
		.all()) {
		const nr = anlagenNummer(x.id);
		const bezahlt = x.zahlungsdatum ?? x.anschaffungsdatum;
		posten.push({
			...ohne,
			typ: 'anlage',
			id: x.id,
			bereich: 'Anlage',
			nr,
			datum: x.anschaffungsdatum,
			bezahlt: formatDatum(bezahlt),
			text: x.bezeichnung,
			betragCent: x.betragBruttoCent,
			name: `${nr}_${x.anschaffungsdatum}_${x.bezeichnung}`,
			dateien: belegeVon('anlage', x.id),
			hinweis:
				bezahlt.slice(0, 4) === x.anschaffungsdatum.slice(0, 4)
					? ''
					: `Angeschafft ${x.anschaffungsdatum.slice(0, 4)}, bezahlt ${bezahlt.slice(0, 4)}`
		});
	}

	for (const f of db
		.select()
		.from(finanzierungen)
		.where(and(eq(finanzierungen.firmaId, firmaId), imJahr(finanzierungen.datum, jahr)))
		.orderBy(asc(finanzierungen.datum), asc(finanzierungen.id))
		.all()) {
		const art = f.art as FinanzierungsArt;
		const nr = finanzierungsNummer(f.id);
		posten.push({
			...ohne,
			typ: 'finanzierung',
			id: f.id,
			bereich: 'Finanzierung',
			nr,
			datum: f.datum,
			bezahlt: formatDatum(f.datum),
			text: f.beschreibung || FINANZIERUNGSARTEN[art].titel,
			betragCent: vorzeichenBetrag(art, f.betragCent),
			name: `${nr}_${f.datum}_${FINANZIERUNGSARTEN[art].titel}`,
			dateien: belegeVon('finanzierung', f.id)
		});
	}
	return posten;
}

/** Posten ohne (lesbare) Datei – zum Anzeigen vor dem Herunterladen, ohne die Dateien zu lesen */
export function fehlendeBelege(basis: string, posten: BelegPosten[]) {
	const vorhanden = (pfad: string) => {
		try {
			return existsSync(pfadInAblage(basis, pfad));
		} catch {
			return false;
		}
	};
	return posten.flatMap((p) => {
		if (!p.dateien.length) return [p];
		return p.dateien.every((d) => vorhanden(d.pfad))
			? []
			: [{ ...p, grund: 'Datei fehlt in der Ablage', erzeugbar: false }];
	});
}

export function belegExport(
	db: DB,
	basis: string,
	firmaId: number,
	jahr: number,
	/** Weitere Dateien im ZIP (z. B. DATEV-Buchungsstapel) */
	zusatz: ZipEintrag[] = []
) {
	const ordner = `Belege_${jahr}`;
	const eintraege: ZipEintrag[] = [];
	const vergeben = new Set<string>();
	const verzeichnis: string[][] = [
		[
			'Bereich',
			'Nr.',
			'Datum',
			'Bezahlt',
			'Name / Beschreibung',
			'Betrag',
			'Datei',
			'SHA-256',
			'Hinweis'
		]
	];
	let fehlend = 0;

	function ablegen(unterordner: string, wunsch: string, dateiId: number) {
		const { datei, inhalt, unveraendert } = leseDatei(db, basis, dateiId);
		const ext = endung(datei.originalName, datei.mime);
		const stamm = sichererName(wunsch);
		let pfad = `${ordner}/${unterordner}/${stamm}${ext}`;
		for (let n = 2; vergeben.has(pfad.toLowerCase()); n++)
			pfad = `${ordner}/${unterordner}/${stamm}_${n}${ext}`;
		vergeben.add(pfad.toLowerCase());
		eintraege.push({ name: pfad, inhalt, datum: datei.erstelltAm });
		return {
			pfad: pfad.slice(ordner.length + 1),
			sha: datei.sha256,
			hinweis: unveraendert ? '' : 'ACHTUNG: Datei weicht von der gespeicherten Prüfsumme ab'
		};
	}

	for (const p of belegPosten(db, firmaId, jahr)) {
		const zeile = [p.bereich, p.nr, formatDatum(p.datum), p.bezahlt, p.text, csvZahl(p.betragCent)];
		const hinweis = (...teile: string[]) => [p.hinweis, ...teile].filter(Boolean).join('; ');
		if (!p.dateien.length) {
			fehlend++;
			verzeichnis.push([...zeile, '', '', hinweis(p.grund)]);
			continue;
		}
		// PDF und XML einer Rechnung heißen gleich, mehrere Belege einer Ausgabe werden gezählt
		const zaehlen = p.typ !== 'rechnung' && p.dateien.length > 1;
		for (const [i, d] of p.dateien.entries()) {
			try {
				const a = ablegen(ORDNER[p.typ], zaehlen ? `${p.name}_${i + 1}` : p.name, d.id);
				verzeichnis.push([...zeile, a.pfad, a.sha, hinweis(a.hinweis)]);
			} catch {
				// Eine fehlende Datei hält den Rest nicht auf; das Verzeichnis nennt sie
				fehlend++;
				verzeichnis.push([...zeile, '', '', hinweis('Datei fehlt in der Ablage')]);
			}
		}
	}

	const jetzt = new Date();
	const belege = eintraege.length;
	eintraege.unshift(
		{ name: `${ordner}/EUER_${jahr}.xlsx`, inhalt: euerXlsx(db, firmaId, jahr), datum: jetzt },
		{
			name: `${ordner}/EUER_${jahr}.csv`,
			inhalt: Buffer.from(euerCsv(db, firmaId, jahr), 'utf8'),
			datum: jetzt
		},
		{
			name: `${ordner}/Verzeichnis.csv`,
			inhalt: Buffer.from(alsCsv(verzeichnis), 'utf8'),
			datum: jetzt
		},
		...zusatz
	);
	return { zip: erzeugeZip(eintraege), dateien: belege, fehlend };
}
