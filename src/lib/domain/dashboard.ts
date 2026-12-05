// Übersicht: Einnahmen, Ausgaben und Gewinn je Monat und für frei wählbare Zeiträume.
// Grundlage sind dieselben Daten wie in der EÜR (Zufluss-/Abflussprinzip); die zwölf Monate
// eines Jahres ergeben in Summe exakt die Jahreswerte der EÜR.

import type { AnlageFuerAfa } from './afa';

export interface MonatsWert {
	/** 1–12 */
	monat: number;
	einnahmen: number;
	ausgaben: number;
	gewinn: number;
}

export interface MonatsEingabe {
	einnahmen: { datum: string; betragCent: number }[];
	/** Bezahlte Ausgaben (brutto = netto + Vorsteuer, wie in der EÜR). */
	ausgaben: { zahlungsdatum: string | null; betragBruttoCent: number }[];
	anlagen: (AnlageFuerAfa & { bezahltAm: string; vorsteuerCent: number })[];
}

const gerundet = (zaehler: number, nenner: number) => {
	const q = zaehler / nenner;
	return q < 0 ? -Math.round(-q) : Math.round(q);
};

const monatVon = (datum: string) => Number(datum.slice(5, 7));

/**
 * Abschreibung je Monat eines Jahres (Index 0 = Januar). Sofortabzug, GWG und digitale
 * Wirtschaftsgüter fallen in den Anschaffungsmonat; linear und Sammelposten werden kumuliert
 * gerundet verteilt – genauso wie im Jahresplan, daher stimmt die Jahressumme exakt.
 */
export function afaJeMonat(a: AnlageFuerAfa, jahr: number): number[] {
	const ak = a.anschaffungskostenCent;
	const startJahr = Number(a.anschaffungsdatum.slice(0, 4));
	const startMonat = monatVon(a.anschaffungsdatum);
	const werte = Array<number>(12).fill(0);
	if (jahr < startJahr) return werte;
	if (a.methode === 'sofort' || a.methode === 'gwg' || a.methode === 'digital') {
		if (jahr === startJahr) werte[startMonat - 1] = ak;
		return werte;
	}
	// Anzahl der abgelaufenen AfA-Monate am Ende von Monat m des Jahres
	const kumuliert = (m: number): number => {
		if (a.methode === 'sammelposten') {
			// fünf volle Jahre ab Januar des Anschaffungsjahres
			const monate = Math.min(60, Math.max(0, (jahr - startJahr) * 12 + m));
			return gerundet(ak * monate, 60);
		}
		const gesamt = Math.max(1, a.nutzungsdauerJahre) * 12;
		const monate = Math.min(gesamt, Math.max(0, (jahr - startJahr) * 12 + m - startMonat + 1));
		return gerundet(ak * monate, gesamt);
	};
	for (let m = 1; m <= 12; m++) werte[m - 1] = kumuliert(m) - kumuliert(m - 1);
	return werte;
}

/** Zwölf Monatswerte eines Jahres. */
export function monatsWerte(jahr: number, e: MonatsEingabe): MonatsWert[] {
	const ein = Array<number>(12).fill(0);
	const aus = Array<number>(12).fill(0);
	const imJahr = (d: string | null): d is string => !!d && d.startsWith(`${jahr}-`);
	for (const x of e.einnahmen) if (imJahr(x.datum)) ein[monatVon(x.datum) - 1] += x.betragCent;
	for (const x of e.ausgaben)
		if (imJahr(x.zahlungsdatum)) aus[monatVon(x.zahlungsdatum) - 1] += x.betragBruttoCent;
	for (const a of e.anlagen) {
		if (imJahr(a.bezahltAm)) aus[monatVon(a.bezahltAm) - 1] += a.vorsteuerCent;
		afaJeMonat(a, jahr).forEach((v, i) => (aus[i] += v));
	}
	return ein.map((einnahmen, i) => ({
		monat: i + 1,
		einnahmen,
		ausgaben: aus[i],
		gewinn: einnahmen - aus[i]
	}));
}

// ------------------------------------------------------------------ Zeiträume

export type ZeitraumArt = 'monat' | 'quartal' | 'jahr';
export type Vergleich = 'vorperiode' | 'vorjahr';

export interface Zeitraum {
	art: ZeitraumArt;
	jahr: number;
	/** monat: 1–12, quartal: 1–4, jahr: 1 */
	nr: number;
}

export const MONATSNAMEN = [
	'Januar',
	'Februar',
	'März',
	'April',
	'Mai',
	'Juni',
	'Juli',
	'August',
	'September',
	'Oktober',
	'November',
	'Dezember'
];

/** Zeitraum aus der URL (`monat=2026-10`, `quartal=2026-3`, `jahr=2026`); sonst der aktuelle. */
export function leseZeitraum(art: string | null, wert: string | null, heute: string): Zeitraum {
	const jahrHeute = Number(heute.slice(0, 4));
	const monatHeute = monatVon(heute);
	const a: ZeitraumArt = art === 'monat' || art === 'quartal' ? art : 'jahr';
	const m = /^(\d{4})(?:-(\d{1,2}))?$/.exec(wert ?? '');
	const jahr = m ? Number(m[1]) : jahrHeute;
	const max = a === 'monat' ? 12 : a === 'quartal' ? 4 : 1;
	const standard = a === 'monat' ? monatHeute : a === 'quartal' ? Math.ceil(monatHeute / 3) : 1;
	const nr = m?.[2] ? Number(m[2]) : standard;
	if (jahr < 1900 || jahr > 2999 || nr < 1 || nr > max)
		return { art: a, jahr: jahrHeute, nr: standard };
	return { art: a, jahr, nr };
}

export function zeitraumWert(z: Zeitraum): string {
	return z.art === 'jahr' ? String(z.jahr) : `${z.jahr}-${z.nr}`;
}

export function zeitraumTitel(z: Zeitraum): string {
	if (z.art === 'monat') return `${MONATSNAMEN[z.nr - 1]} ${z.jahr}`;
	if (z.art === 'quartal') return `${z.nr}. Quartal ${z.jahr}`;
	return String(z.jahr);
}

/** Monate (1–12) des Zeitraums innerhalb seines Jahres. */
export function monateVon(z: Zeitraum): number[] {
	if (z.art === 'monat') return [z.nr];
	if (z.art === 'quartal') return [1, 2, 3].map((i) => (z.nr - 1) * 3 + i);
	return Array.from({ length: 12 }, (_, i) => i + 1);
}

/** Verschiebt um `schritte` Perioden derselben Art (negativ = zurück). */
export function verschiebe(z: Zeitraum, schritte: number): Zeitraum {
	const proJahr = z.art === 'monat' ? 12 : z.art === 'quartal' ? 4 : 1;
	const index = z.jahr * proJahr + (z.nr - 1) + schritte;
	return { art: z.art, jahr: Math.floor(index / proJahr), nr: (index % proJahr) + 1 };
}

export function vergleichsZeitraum(z: Zeitraum, v: Vergleich): Zeitraum {
	return v === 'vorjahr' ? { ...z, jahr: z.jahr - 1 } : verschiebe(z, -1);
}

export interface Summen {
	einnahmen: number;
	ausgaben: number;
	gewinn: number;
}

export function summiere(monate: MonatsWert[], auswahl: number[]): Summen {
	const s = { einnahmen: 0, ausgaben: 0, gewinn: 0 };
	for (const w of monate)
		if (auswahl.includes(w.monat)) {
			s.einnahmen += w.einnahmen;
			s.ausgaben += w.ausgaben;
			s.gewinn += w.gewinn;
		}
	return s;
}

/** Veränderung in Prozent; null, wenn der Vergleichswert 0 ist (keine sinnvolle Quote). */
export function veraenderungProzent(jetzt: number, vorher: number): number | null {
	return vorher === 0 ? null : Math.round(((jetzt - vorher) / Math.abs(vorher)) * 100);
}
