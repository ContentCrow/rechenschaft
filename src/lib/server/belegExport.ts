/**
 * Belege-Export eines Jahres als ZIP mit lesbarer Struktur:
 *
 *   Belege_2025/
 *     EUER_2025.xlsx / .csv  – Gewinn-/Cash-Flow-Rechnung und Einzelaufstellungen
 *     Verzeichnis.csv        – jede Datei mit Prüfsumme; fehlende Belege sind aufgeführt
 *     Ausgaben/001_Netcup_Webhosting 3000 12 Monate.pdf
 *     Rechnungen/0041_Kundenname.pdf
 *     Anlagen/2025-10-15_Notebook.pdf
 *     Finanzierungen/2025-02-03_Privatentnahme.pdf
 *
 * Zuordnung zum Jahr: Ausgaben nach Zahlungsdatum (wie in der EÜR; offene nach Belegdatum),
 * Rechnungen nach Rechnungsdatum, Anlagen nach Anschaffungsdatum, Finanzierungen nach Datum.
 * Die gespeicherten Dateien bleiben unverändert – der Export kopiert nur.
 */
import { and, asc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { anlagen, ausgaben, dateien, finanzierungen } from './db/schema';
import { leseDatei } from './dateien';
import { listeRechnungen } from './rechnungen';
import { alsCsv, csvZahl, euerCsv } from './euerCsv';
import { erzeugeZip, type ZipEintrag } from './zip';
import { endung, sichererName } from './dateiname';
export { endung, sichererName } from './dateiname';
import { euerXlsx } from './euerXlsx';
import { formatDatum } from '#lib/domain/datum.js';
import { FINANZIERUNGSARTEN, vorzeichenBetrag, type FinanzierungsArt } from '#lib/domain/euer.js';

type Besitzer = 'ausgabe' | 'anlage' | 'finanzierung';

const imJahr = (spalte: unknown, jahr: number) => sql`substr(${spalte}, 1, 4) = ${String(jahr)}`;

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

	const belegeVon = (typ: Besitzer, id: number) =>
		db
			.select({ id: dateien.id })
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

	function mitBelegen(
		bereich: string,
		unterordner: string,
		typ: Besitzer,
		id: number,
		name: string,
		zeile: string[]
	) {
		const liste = belegeVon(typ, id);
		if (liste.length === 0) {
			verzeichnis.push([bereich, ...zeile, '', '', 'kein Beleg hinterlegt']);
			return;
		}
		for (const [i, b] of liste.entries()) {
			const a = ablegen(unterordner, liste.length > 1 ? `${name}_${i + 1}` : name, b.id);
			verzeichnis.push([bereich, ...zeile, a.pfad, a.sha, a.hinweis]);
		}
	}

	// Ausgaben: nach Zahlungsjahr; noch offene nach Belegjahr
	const ausgabenListe = db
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
		.all();
	for (const a of ausgabenListe)
		mitBelegen(
			'Ausgabe',
			'Ausgaben',
			'ausgabe',
			a.id,
			[a.nummer, a.empfaenger, a.beschreibung].filter(Boolean).join('_'),
			[
				a.nummer,
				formatDatum(a.belegdatum),
				a.zahlungsdatum ? formatDatum(a.zahlungsdatum) : 'offen',
				[a.empfaenger, a.beschreibung].filter(Boolean).join(' – '),
				csvZahl(a.betragBruttoCent)
			]
		);

	// Rechnungen (abgeschlossen, inkl. Storno) nach Rechnungsdatum
	for (const r of listeRechnungen(db, firmaId)
		.filter((r) => r.nummer && r.rechnungsdatum.startsWith(`${jahr}-`))
		.sort((a, b) => (a.nummer! < b.nummer! ? -1 : 1))) {
		const zeile = [
			r.nummer!,
			formatDatum(r.rechnungsdatum),
			r.zahlungsdatum && r.status === 'bezahlt' ? formatDatum(r.zahlungsdatum) : r.status,
			r.kundeName,
			csvZahl(r.summeBruttoCent)
		];
		const pdf = r.quelle === 'import' ? (r.originalPdfDateiId ?? r.pdfDateiId) : r.pdfDateiId;
		if (!pdf) {
			verzeichnis.push([
				r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung',
				...zeile,
				'',
				'',
				r.quelle === 'import'
					? 'Original-PDF nicht importiert'
					: 'PDF noch nicht erzeugt – Rechnung in der App öffnen und einmal herunterladen'
			]);
			continue;
		}
		const a = ablegen('Rechnungen', `${r.nummer}_${r.kundeName}`, pdf);
		verzeichnis.push([
			r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung',
			...zeile,
			a.pfad,
			a.sha,
			a.hinweis
		]);
	}

	for (const x of db
		.select()
		.from(anlagen)
		.where(and(eq(anlagen.firmaId, firmaId), imJahr(anlagen.anschaffungsdatum, jahr)))
		.orderBy(asc(anlagen.anschaffungsdatum))
		.all())
		mitBelegen('Anlage', 'Anlagen', 'anlage', x.id, `${x.anschaffungsdatum}_${x.bezeichnung}`, [
			'',
			formatDatum(x.anschaffungsdatum),
			formatDatum(x.zahlungsdatum ?? x.anschaffungsdatum),
			x.bezeichnung,
			csvZahl(x.betragBruttoCent)
		]);

	for (const f of db
		.select()
		.from(finanzierungen)
		.where(and(eq(finanzierungen.firmaId, firmaId), imJahr(finanzierungen.datum, jahr)))
		.orderBy(asc(finanzierungen.datum))
		.all()) {
		const art = f.art as FinanzierungsArt;
		mitBelegen(
			'Finanzierung',
			'Finanzierungen',
			'finanzierung',
			f.id,
			`${f.datum}_${FINANZIERUNGSARTEN[art].titel}`,
			[
				'',
				formatDatum(f.datum),
				formatDatum(f.datum),
				f.beschreibung || FINANZIERUNGSARTEN[art].titel,
				csvZahl(vorzeichenBetrag(art, f.betragCent))
			]
		);
	}

	const jetzt = new Date();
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
	const fehlend = verzeichnis.slice(1).filter((z) => z[6] === '').length;
	return {
		zip: erzeugeZip(eintraege),
		dateien: eintraege.length - 3 - zusatz.length,
		fehlend
	};
}
