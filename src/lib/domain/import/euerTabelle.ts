/**
 * Import aus der bisherigen EÜR-Excel-Tabelle bzw. einer einfachen Ausgabenliste.
 *
 * Erkannt werden Tabellenblätter an ihren Spaltenköpfen (die Kopfzeile darf weiter unten
 * stehen, darüber Titel/Erklärtext):
 * - Ausgaben:     Beleg Nr. | Rechnungsdatum | Zahlungsdatum | Beleg - Geschäftsvorgang |
 *                 Betrag brutto | UST | Betrag Netto | Bemerkung  (+ optional Zahlungsempfänger)
 * - Finanzierung: Datum | Einlage - … - Entnahme | Betrag (Entnahmen negativ)
 * - Einnahmen:    Rechnungs-Nr. | Zahlungsdatum | Betrag brutto – nur, um Zahlungsdaten
 *                 importierter Rechnungen nachzutragen.
 */
import { nettoAusBruttoCent } from '../geld';
import { parseDatum } from '../datum';
import { ausgabeHinweise, trenneEmpfaenger } from '../ausgabe';
import type { FinanzierungsArt } from '../euer';
import type { Zelle } from './invoizKunden';

export interface Blatt {
	name: string;
	zeilen: Zelle[][];
}

const text = (z: Zelle) =>
	z === null || z === undefined
		? ''
		: z instanceof Date
			? isoAusDate(z)
			: String(z).replace(/\s+/g, ' ').trim();

/** read-excel-file liefert Datumszellen als Date in UTC-Mitternacht. */
function isoAusDate(d: Date) {
	return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function datum(z: Zelle): string | null {
	if (z instanceof Date) return isoAusDate(z);
	if (typeof z === 'number' && z > 20000 && z < 80000) {
		// Excel-Seriennummer (Tage seit 30.12.1899)
		return isoAusDate(new Date(Date.UTC(1899, 11, 30) + z * 86_400_000));
	}
	const s = text(z);
	if (!s) return null;
	return parseDatum(s);
}

function cent(z: Zelle): number {
	if (typeof z === 'number') return Math.round(z * 100);
	const s = text(z).replace(/\s|€/g, '');
	if (s === '') return 0;
	const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
	if (!Number.isFinite(n)) throw new Error(`Betrag „${text(z)}“ ist ungültig`);
	return Math.round(n * 100);
}

/** 0.19 / 19 / "19%" / "19 %" / "0,07" → Hundertstel-Prozent */
function steuersatz(z: Zelle): number {
	let n: number;
	if (typeof z === 'number') n = z;
	else {
		const s = text(z).replace(/\s|%/g, '').replace(',', '.');
		if (s === '') return 0;
		n = Number(s);
		if (!Number.isFinite(n)) throw new Error(`Steuersatz „${text(z)}“ ist ungültig`);
		if (text(z).includes('%')) return Math.round(n * 100);
	}
	return Math.round((n <= 1 ? n * 100 : n) * 100);
}

const norm = (s: string) =>
	s
		.toLowerCase()
		.replace(/[\s_]+/g, ' ')
		.replace(/\s*-\s*/g, '-')
		.trim();

type Feld = string;

/** Sucht in den ersten 15 Zeilen eine Kopfzeile, die alle Pflichtspalten enthält. */
function findeKopf(
	zeilen: Zelle[][],
	alias: Record<string, Feld>,
	pflicht: Feld[]
): { index: number; spalten: (Feld | undefined)[] } | null {
	for (let i = 0; i < Math.min(zeilen.length, 15); i++) {
		const spalten = zeilen[i].map((z) => alias[norm(text(z))]);
		if (pflicht.every((p) => spalten.includes(p))) return { index: i, spalten };
	}
	return null;
}

const leer = (r: Zelle[]) => r.every((z) => text(z) === '');

// ------------------------------------------------------------------ Ausgaben

const AUSGABEN_ALIAS: Record<string, Feld> = {
	'beleg nr.': 'nummer',
	'beleg-nr.': 'nummer',
	'beleg nr': 'nummer',
	belegnummer: 'nummer',
	'beleg-nummer': 'nummer',
	ausgabennummer: 'nummer',
	'nr.': 'nummer',
	nr: 'nummer',
	rechnungsdatum: 'belegdatum',
	belegdatum: 'belegdatum',
	datum: 'belegdatum',
	zahlungsdatum: 'zahlungsdatum',
	'bezahlt am': 'zahlungsdatum',
	'beleg-geschäftsvorgang': 'beschreibung',
	geschäftsvorgang: 'beschreibung',
	beschreibung: 'beschreibung',
	bezeichnung: 'beschreibung',
	verwendungszweck: 'beschreibung',
	zahlungsempfänger: 'empfaenger',
	empfänger: 'empfaenger',
	lieferant: 'empfaenger',
	'betrag brutto': 'brutto',
	brutto: 'brutto',
	bruttobetrag: 'brutto',
	betrag: 'brutto',
	ust: 'satz',
	mwst: 'satz',
	'ust-satz': 'satz',
	'mwst-satz': 'satz',
	steuersatz: 'satz',
	'betrag netto': 'netto',
	netto: 'netto',
	nettobetrag: 'netto',
	bemerkung: 'bemerkung',
	notiz: 'bemerkung',
	zahlungsart: 'bemerkung'
};

export interface AusgabeZeile {
	zeile: number;
	/** Laufende Nummer aus „Beleg Nr.“ (numerisch, für die Zuordnung der Belegdateien). */
	nr: number | null;
	nummerRoh: string;
	empfaenger: string;
	beschreibung: string;
	belegdatum: string;
	zahlungsdatum: string | null;
	bruttoCent: number;
	steuersatzHundertstel: number;
	nettoCent: number;
	bemerkung: string;
	fehler: string[];
	hinweise: string[];
}

export function parseAusgaben(blatt: Blatt): AusgabeZeile[] | null {
	const kopf = findeKopf(blatt.zeilen, AUSGABEN_ALIAS, ['nummer', 'belegdatum', 'brutto']);
	if (!kopf) return null;
	const spalte = (feld: string) => kopf.spalten.indexOf(feld);
	const ergebnis: AusgabeZeile[] = [];
	blatt.zeilen.slice(kopf.index + 1).forEach((r, i) => {
		const wert = (feld: string) => (spalte(feld) >= 0 ? r[spalte(feld)] : null);
		// Zeilen, in denen nur Formeln stehen (z. B. Netto = 0), zählen als leer
		if (['nummer', 'belegdatum', 'beschreibung', 'brutto'].every((f) => text(wert(f)) === ''))
			return;
		const fehler: string[] = [];
		const hinweise: string[] = [];
		const nummerRoh = text(wert('nummer'));
		const nr = /^\d+$/.test(nummerRoh) ? Number(nummerRoh) : null;
		if (nr === null) fehler.push(`Beleg-Nr. „${nummerRoh}“ ist keine Zahl`);
		const vorgang = text(wert('beschreibung'));
		let { empfaenger, beschreibung } = trenneEmpfaenger(vorgang);
		const empfaengerSpalte = text(wert('empfaenger'));
		if (empfaengerSpalte) {
			empfaenger = empfaengerSpalte;
			beschreibung = vorgang;
		}
		if (!empfaenger) hinweise.push('Kein Zahlungsempfänger erkannt – bitte nachtragen');
		const z: AusgabeZeile = {
			zeile: kopf.index + i + 2,
			nr,
			nummerRoh,
			empfaenger,
			beschreibung,
			belegdatum: '',
			zahlungsdatum: null,
			bruttoCent: 0,
			steuersatzHundertstel: 0,
			nettoCent: 0,
			bemerkung: text(wert('bemerkung')),
			fehler,
			hinweise
		};
		try {
			z.belegdatum = datum(wert('belegdatum')) ?? '';
			if (!z.belegdatum) fehler.push('Rechnungsdatum fehlt');
		} catch (e) {
			fehler.push((e as Error).message);
		}
		try {
			z.zahlungsdatum = datum(wert('zahlungsdatum'));
			if (!z.zahlungsdatum) hinweise.push('Ohne Zahlungsdatum – wird als „offen“ importiert');
		} catch (e) {
			fehler.push((e as Error).message);
		}
		try {
			z.bruttoCent = cent(wert('brutto'));
			if (z.bruttoCent <= 0) fehler.push('Betrag brutto fehlt oder ist nicht positiv');
		} catch (e) {
			fehler.push((e as Error).message);
		}
		try {
			z.steuersatzHundertstel = steuersatz(wert('satz'));
		} catch (e) {
			fehler.push((e as Error).message);
		}
		z.nettoCent = nettoAusBruttoCent(z.bruttoCent, z.steuersatzHundertstel);
		if (spalte('netto') >= 0 && text(wert('netto')) !== '') {
			try {
				const n = cent(wert('netto'));
				if (Math.abs(n - z.nettoCent) > 1)
					hinweise.push(
						`Netto in der Tabelle (${(n / 100).toFixed(2)}) weicht vom berechneten Wert (${(z.nettoCent / 100).toFixed(2)}) ab`
					);
			} catch {
				/* Netto ist nur zur Kontrolle */
			}
		}
		if (z.belegdatum) hinweise.push(...ausgabeHinweise({ ...z, betragNettoCent: z.nettoCent }));
		ergebnis.push(z);
	});
	const doppelt = new Set<number>();
	const gesehen = new Set<number>();
	for (const z of ergebnis) if (z.nr !== null) (gesehen.has(z.nr) ? doppelt : gesehen).add(z.nr);
	for (const z of ergebnis)
		if (z.nr !== null && doppelt.has(z.nr)) z.fehler.push(`Beleg-Nr. ${z.nr} kommt mehrfach vor`);
	return ergebnis;
}

// ------------------------------------------------------------------ Finanzierung

const FINANZ_ALIAS: Record<string, Feld> = {
	datum: 'datum',
	'einlage-darlehen-tilgung-gesellschafterauszahlung-entnahme': 'art',
	art: 'art',
	vorgang: 'art',
	beschreibung: 'art',
	betrag: 'betrag'
};

export interface FinanzierungZeile {
	zeile: number;
	datum: string;
	art: FinanzierungsArt | null;
	betragCent: number;
	beschreibung: string;
	fehler: string[];
}

function erkenneArt(s: string, vorzeichen: number): FinanzierungsArt | null {
	const t = s.toLowerCase();
	if (/tilgung|rückzahlung/.test(t)) return 'tilgung';
	if (/darlehen|kredit/.test(t)) return vorzeichen < 0 ? 'tilgung' : 'darlehen';
	if (/entnahme|tätigkeitsvergütung|auszahlung/.test(t)) return 'entnahme';
	if (/einlage/.test(t)) return 'einlage';
	return null;
}

export function parseFinanzierung(blatt: Blatt): FinanzierungZeile[] | null {
	const kopf = findeKopf(blatt.zeilen, FINANZ_ALIAS, ['datum', 'art', 'betrag']);
	if (!kopf) return null;
	const spalte = (feld: string) => kopf.spalten.indexOf(feld);
	const ergebnis: FinanzierungZeile[] = [];
	blatt.zeilen.slice(kopf.index + 1).forEach((r, i) => {
		if (leer(r)) return;
		const fehler: string[] = [];
		const beschreibung = text(r[spalte('art')]);
		let betrag = 0;
		try {
			betrag = cent(r[spalte('betrag')]);
		} catch (e) {
			fehler.push((e as Error).message);
		}
		let d = '';
		try {
			d = datum(r[spalte('datum')]) ?? '';
			if (!d) fehler.push('Datum fehlt');
		} catch (e) {
			fehler.push((e as Error).message);
		}
		const art = erkenneArt(beschreibung, Math.sign(betrag));
		if (!art)
			fehler.push(`Art „${beschreibung}“ nicht erkannt (Einlage/Entnahme/Darlehen/Tilgung)`);
		else if ((art === 'einlage' || art === 'darlehen') !== betrag > 0 && betrag !== 0)
			fehler.push('Vorzeichen passt nicht zur Art (Einlagen positiv, Entnahmen negativ)');
		if (betrag === 0) fehler.push('Betrag fehlt');
		ergebnis.push({
			zeile: kopf.index + i + 2,
			datum: d,
			art,
			betragCent: Math.abs(betrag),
			beschreibung,
			fehler
		});
	});
	return ergebnis;
}

// ------------------------------------------------------------------ Einnahmen (Zahlungsdaten)

const EINNAHMEN_ALIAS: Record<string, Feld> = {
	'rechnungs-nr.': 'nummer',
	rechnungsnummer: 'nummer',
	'rechnungs-nr': 'nummer',
	zahlungsdatum: 'zahlungsdatum',
	'betrag brutto': 'brutto',
	brutto: 'brutto'
};

export interface EinnahmeZeile {
	zeile: number;
	/** Nur die Ziffern der Rechnungsnummer („R-0012“ → „0012“), für die Zuordnung. */
	nummer: string;
	nummerRoh: string;
	zahlungsdatum: string | null;
	bruttoCent: number;
	fehler: string[];
}

export function parseEinnahmen(blatt: Blatt): EinnahmeZeile[] | null {
	const kopf = findeKopf(blatt.zeilen, EINNAHMEN_ALIAS, ['nummer', 'zahlungsdatum']);
	if (!kopf) return null;
	const spalte = (feld: string) => kopf.spalten.indexOf(feld);
	const ergebnis: EinnahmeZeile[] = [];
	blatt.zeilen.slice(kopf.index + 1).forEach((r, i) => {
		if (leer(r)) return;
		const nummerRoh = text(r[spalte('nummer')]);
		if (!nummerRoh) return;
		const fehler: string[] = [];
		let zahlungsdatum: string | null = null;
		try {
			zahlungsdatum = datum(r[spalte('zahlungsdatum')]);
		} catch (e) {
			fehler.push((e as Error).message);
		}
		let brutto = 0;
		if (spalte('brutto') >= 0)
			try {
				brutto = cent(r[spalte('brutto')]);
			} catch {
				/* nur zur Kontrolle */
			}
		ergebnis.push({
			zeile: kopf.index + i + 2,
			nummer: nummerRoh.replace(/\D/g, ''),
			nummerRoh,
			zahlungsdatum,
			bruttoCent: brutto,
			fehler
		});
	});
	return ergebnis;
}

// ------------------------------------------------------------------ Belegdateien

/**
 * Ausgabennummer aus einem Dateinamen: genau eine alleinstehende dreistellige Zahl
 * („001_Netcup.pdf“, „Beleg 012 Amazon.jpg“). Datumsangaben (2025-06-17) zählen nicht.
 */
export function belegNummerAusDateiname(name: string): number | null {
	const ohneEndung = name.replace(/\.[^.]+$/, '');
	const treffer = ohneEndung.match(/(?<!\d)\d{3}(?!\d)/g) ?? [];
	const eindeutig = [...new Set(treffer)];
	return eindeutig.length === 1 ? Number(eindeutig[0]) : null;
}

/** Alle Blätter einer Arbeitsmappe auswerten. */
export function parseEuerMappe(blaetter: Blatt[]) {
	let ausgaben: { blatt: string; zeilen: AusgabeZeile[] } | null = null;
	let finanzierung: { blatt: string; zeilen: FinanzierungZeile[] } | null = null;
	let einnahmen: { blatt: string; zeilen: EinnahmeZeile[] } | null = null;
	for (const b of blaetter) {
		// Einnahmen zuerst prüfen: das Blatt hat auch „Beleg Nr.“ und „Rechnungsdatum“.
		if (!einnahmen) {
			const e = parseEinnahmen(b);
			if (e) {
				einnahmen = { blatt: b.name, zeilen: e };
				continue;
			}
		}
		if (!ausgaben) {
			const a = parseAusgaben(b);
			if (a) {
				ausgaben = { blatt: b.name, zeilen: a };
				continue;
			}
		}
		if (!finanzierung) {
			const f = parseFinanzierung(b);
			if (f) finanzierung = { blatt: b.name, zeilen: f };
		}
	}
	return { ausgaben, finanzierung, einnahmen };
}
