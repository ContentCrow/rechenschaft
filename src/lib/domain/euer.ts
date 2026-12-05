/**
 * Jährliche Gewinn- und Cash-Flow-Rechnung nach dem Schema der bisherigen Excel-Vorlage:
 *
 *   Betriebseinnahmen netto + vereinnahmte USt              = Summe Betriebseinnahmen
 *   Betriebsausgaben netto + enthaltene Vorsteuer + AfA      = Summe Betriebsausgaben
 *   Summe Einnahmen − Summe Ausgaben                         = Gewinn / Verlust
 *   AfA − Investitionen + Finanzierung (Einlagen − Entnahmen) = Cash-Flow
 *   Gewinn + Cash-Flow                                       = Überschuss / Defizit
 *
 * Alles nach Zahlungsdatum (Zu- und Abflussprinzip, § 11 EStG); Abschreibungen nach AfA-Plan.
 */
import { parseBetragCent } from './geld';
import { istIsoDatum, parseDatum } from './datum';
import { afaImJahr, type AnlageFuerAfa } from './afa';

export type FinanzierungsArt = 'einlage' | 'entnahme' | 'darlehen' | 'tilgung';

export const FINANZIERUNGSARTEN: Record<
	FinanzierungsArt,
	{ titel: string; vorzeichen: 1 | -1; hilfe: string }
> = {
	einlage: {
		titel: 'Privateinlage',
		vorzeichen: 1,
		hilfe: 'Geld vom Privatkonto ins Geschäft, oder privat bezahlte Betriebsausgabe'
	},
	entnahme: {
		titel: 'Privatentnahme',
		vorzeichen: -1,
		hilfe: 'Geld aus dem Geschäft für private Zwecke'
	},
	darlehen: { titel: 'Darlehen erhalten', vorzeichen: 1, hilfe: 'Auszahlung eines Kredits' },
	tilgung: {
		titel: 'Darlehenstilgung',
		vorzeichen: -1,
		hilfe: 'Rückzahlung (nur der Tilgungsanteil; Zinsen sind Betriebsausgaben)'
	}
};

export const vorzeichenBetrag = (art: FinanzierungsArt, betragCent: number) =>
	FINANZIERUNGSARTEN[art].vorzeichen * betragCent;

export interface EuerEingabe {
	jahr: number;
	/** Zahlungseingänge des Jahres mit anteiliger Umsatzsteuer (bei Kleinunternehmern 0). */
	einnahmen: { betragCent: number; ustCent: number }[];
	/** Im Jahr bezahlte Ausgaben. */
	ausgaben: { bruttoCent: number; nettoCent: number }[];
	anlagen: (AnlageFuerAfa & {
		/** Datum, an dem die Anschaffung bezahlt wurde (Cash-Flow). */
		bezahltAm: string;
		/** Abziehbare Vorsteuer (nur bei Regelbesteuerung), sonst 0. */
		vorsteuerCent: number;
	})[];
	finanzierungen: { art: FinanzierungsArt; betragCent: number }[];
}

export interface EuerErgebnis {
	jahr: number;
	einnahmenNetto: number;
	vereinnahmteUst: number;
	summeEinnahmen: number;
	ausgabenNetto: number;
	enthalteneVorsteuer: number;
	abschreibungen: number;
	summeAusgaben: number;
	gewinn: number;
	investitionen: number;
	finanzierung: number;
	einlagen: number;
	entnahmen: number;
	cashFlow: number;
	ueberschuss: number;
}

const imJahr = (iso: string, jahr: number) => iso.startsWith(`${jahr}-`);
const summe = (werte: number[]) => werte.reduce((s, w) => s + w, 0);

export function berechneEuer(e: EuerEingabe): EuerErgebnis {
	const vereinnahmteUst = summe(e.einnahmen.map((x) => x.ustCent));
	const einnahmenNetto = summe(e.einnahmen.map((x) => x.betragCent)) - vereinnahmteUst;
	const summeEinnahmen = einnahmenNetto + vereinnahmteUst;

	const bezahlteAnlagen = e.anlagen.filter((a) => imJahr(a.bezahltAm, e.jahr));
	const ausgabenNetto = summe(e.ausgaben.map((a) => a.nettoCent));
	const enthalteneVorsteuer =
		summe(e.ausgaben.map((a) => a.bruttoCent - a.nettoCent)) +
		summe(bezahlteAnlagen.map((a) => a.vorsteuerCent));
	const abschreibungen = summe(e.anlagen.map((a) => afaImJahr(a, e.jahr)));
	const summeAusgaben = ausgabenNetto + enthalteneVorsteuer + abschreibungen;
	const gewinn = summeEinnahmen - summeAusgaben;

	const investitionen = summe(bezahlteAnlagen.map((a) => a.anschaffungskostenCent));
	const betraege = e.finanzierungen.map((f) => vorzeichenBetrag(f.art, f.betragCent));
	const finanzierung = summe(betraege);
	const cashFlow = abschreibungen - investitionen + finanzierung;
	return {
		jahr: e.jahr,
		einnahmenNetto,
		vereinnahmteUst,
		summeEinnahmen,
		ausgabenNetto,
		enthalteneVorsteuer,
		abschreibungen,
		summeAusgaben,
		gewinn,
		investitionen,
		finanzierung,
		einlagen: summe(betraege.filter((b) => b > 0)),
		entnahmen: summe(betraege.filter((b) => b < 0)),
		cashFlow,
		ueberschuss: gewinn + cashFlow
	};
}

// ------------------------------------------------------------------ Wechselkurs

export const KURS_SKALA = 100_000_000;

/** "0,95238254" -> 95238254 (8 Nachkommastellen). */
export function parseKursE8(eingabe: string): number {
	const s = eingabe.trim().replace(/\s/g, '').replace(',', '.');
	if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Kein gültiger Kurs: „${eingabe}“`);
	const [ganz, nach = ''] = s.split('.');
	const wert = Number(ganz) * KURS_SKALA + Number(nach.padEnd(8, '0').slice(0, 8));
	if (wert <= 0) throw new Error('Der Kurs muss größer als 0 sein.');
	return wert;
}

export function formatKurs(kursE8: number, stellen = 8): string {
	return new Intl.NumberFormat('de-DE', {
		minimumFractionDigits: 2,
		maximumFractionDigits: stellen
	}).format(kursE8 / KURS_SKALA);
}

/** Euro-Betrag in Fremdwährung (Cent), 1 EUR = kurs. */
export function inFremdwaehrung(cent: number, kursE8: number): number {
	const q = (cent * kursE8) / KURS_SKALA;
	return q < 0 ? -Math.round(-q) : Math.round(q);
}

export function formatWaehrung(cent: number, waehrung: string): string {
	try {
		return new Intl.NumberFormat('de-DE', { style: 'currency', currency: waehrung }).format(
			cent / 100
		);
	} catch {
		return `${new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cent / 100)} ${waehrung}`;
	}
}

export const istWaehrungscode = (s: string) => /^[A-Z]{3}$/.test(s) && s !== 'EUR';

// ------------------------------------------------------------------ Finanzierung (Formular)

export interface FinanzierungWerte {
	datum: string;
	art: FinanzierungsArt;
	betragCent: number;
	beschreibung: string;
}

export function validiereFinanzierung(e: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	const t = (k: string) => (e[k] ?? '').trim();
	let betrag = 0;
	try {
		betrag = parseBetragCent(t('betrag'));
		if (betrag <= 0)
			fehler.betrag = 'Betrag größer als 0 eingeben – die Richtung ergibt sich aus der Art.';
	} catch {
		fehler.betrag = 'Betrag fehlt oder ist ungültig.';
	}
	let datum = '';
	try {
		datum = istIsoDatum(t('datum')) ? t('datum') : parseDatum(t('datum'));
	} catch {
		fehler.datum = 'Datum fehlt oder ist ungültig.';
	}
	const art = t('art') as FinanzierungsArt;
	if (!(art in FINANZIERUNGSARTEN)) fehler.art = 'Bitte eine Art wählen.';
	const werte: FinanzierungWerte = {
		datum,
		art,
		betragCent: betrag,
		beschreibung: t('beschreibung')
	};
	return { werte, fehler, ok: Object.keys(fehler).length === 0 };
}
