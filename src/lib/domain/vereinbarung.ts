/**
 * Vereinbarungen zu Konditionen und Abrechnung je Kunde (Stundensatz, Rechnungsempfänger,
 * Rhythmus, Umfang) mit Gültigkeitszeitraum. Abgerechnet wird jeweils zum Monatsende:
 * monatlich, alle 3, 6 oder 12 Monate – gezählt ab dem Beginn der Vereinbarung.
 */
import { addiereTage, istIsoDatum, parseDatum } from './datum';
import { parseBetragCent } from './geld';
import { parseDauer } from './zeit';

export type Rhythmus =
	'monatlich' | 'quartalsweise' | 'halbjaehrlich' | 'jaehrlich' | 'einmalig' | 'nach_absprache';

export const RHYTHMEN: Record<Rhythmus, { titel: string; monate: number | null }> = {
	monatlich: { titel: 'monatlich zum Monatsende', monate: 1 },
	quartalsweise: { titel: 'alle 3 Monate zum Monatsende', monate: 3 },
	halbjaehrlich: { titel: 'alle 6 Monate zum Monatsende', monate: 6 },
	jaehrlich: { titel: 'jährlich (Sammelrechnung) zum Monatsende', monate: 12 },
	einmalig: { titel: 'einmalig nach Abschluss', monate: null },
	nach_absprache: { titel: 'nach Absprache', monate: null }
};

export interface VereinbarungDaten {
	id: number;
	gueltigAb: string;
	gueltigBis: string | null;
}

/** Letzter Tag des Monats, der `monate` Monate nach dem Monat von `iso` liegt (0 = derselbe). */
export function monatsende(iso: string, monate = 0): string {
	const [y, m] = iso.split('-').map(Number);
	const d = new Date(Date.UTC(y, m - 1 + monate + 1, 0));
	return d.toISOString().slice(0, 10);
}

/** Tatsächliches Ende: eigenes Enddatum oder der Tag vor Beginn der nächsten Vereinbarung. */
export function effektivesEnde(v: VereinbarungDaten, alle: VereinbarungDaten[]): string | null {
	const naechste = alle
		.filter((x) => x.id !== v.id && x.gueltigAb > v.gueltigAb)
		.sort((a, b) => a.gueltigAb.localeCompare(b.gueltigAb))[0];
	const ersatzEnde = naechste ? addiereTage(naechste.gueltigAb, -1) : null;
	if (v.gueltigBis && ersatzEnde) return v.gueltigBis < ersatzEnde ? v.gueltigBis : ersatzEnde;
	return v.gueltigBis ?? ersatzEnde;
}

/** Die am Datum gültige Vereinbarung (bei mehreren: die zuletzt begonnene). */
export function gueltigAm<T extends VereinbarungDaten>(alle: T[], datum: string): T | null {
	return (
		alle
			.filter((v) => v.gueltigAb <= datum)
			.filter((v) => {
				const ende = effektivesEnde(v, alle);
				return ende === null || datum <= ende;
			})
			.sort((a, b) => b.gueltigAb.localeCompare(a.gueltigAb))[0] ?? null
	);
}

/** Abrechnungszeiträume ab Beginn bis einschließlich `bisSpaetestens` (Periodenende). */
export function abrechnungsPerioden(
	gueltigAb: string,
	ende: string | null,
	rhythmus: Rhythmus,
	bisSpaetestens: string
): { von: string; bis: string }[] {
	const monate = RHYTHMEN[rhythmus].monate;
	if (!monate) return [];
	const perioden: { von: string; bis: string }[] = [];
	let von = gueltigAb;
	for (let i = 0; i < 600; i++) {
		let bis = monatsende(von, monate - 1);
		if (ende && bis > ende) bis = ende;
		if (bis > bisSpaetestens) break;
		perioden.push({ von, bis });
		if (ende && bis >= ende) break;
		von = addiereTage(bis, 1);
	}
	return perioden;
}

/**
 * Abrechnungszeitraum, in dem `datum` liegt. Ohne festen Rhythmus (einmalig/nach Absprache)
 * gilt die ganze Laufzeit der Vereinbarung.
 */
export function periodeAm(
	gueltigAb: string,
	ende: string | null,
	rhythmus: Rhythmus,
	datum: string
): { von: string; bis: string | null } | null {
	if (datum < gueltigAb || (ende && datum > ende)) return null;
	const monate = RHYTHMEN[rhythmus].monate;
	if (!monate) return { von: gueltigAb, bis: ende };
	let von = gueltigAb;
	for (let i = 0; i < 600; i++) {
		let bis = monatsende(von, monate - 1);
		if (ende && bis > ende) bis = ende;
		if (datum <= bis) return { von, bis };
		von = addiereTage(bis, 1);
	}
	return null;
}

const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
/** „03/2026“ oder „Jan–Mär 2026“ bzw. „Nov 2025–Jan 2026“ */
export function zeitraumText(von: string, bis: string): string {
	const [yv, mv] = von.split('-').map(Number);
	const [yb, mb] = bis.split('-').map(Number);
	if (yv === yb && mv === mb) return `${String(mv).padStart(2, '0')}/${yv}`;
	if (yv === yb) return `${MONATE[mv - 1]}–${MONATE[mb - 1]} ${yv}`;
	return `${MONATE[mv - 1]} ${yv}–${MONATE[mb - 1]} ${yb}`;
}

export interface VereinbarungWerte {
	gueltigAb: string;
	gueltigBis: string | null;
	stundensatzCent: number | null;
	rechnungsempfaengerId: number | null;
	rhythmus: Rhythmus;
	umfang: string;
	notiz: string;
	/** Zeitkontingent je Abrechnungszeitraum (Minuten). */
	kontingentMinuten: number | null;
	/** false = nicht gewerblich (Minijob, privat): keine Rechnungen, nicht in der EÜR. */
	gewerblich: boolean;
}

const datum = (s: string) => (istIsoDatum(s) ? s : parseDatum(s));

export function validiereVereinbarung(e: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	const t = (k: string) => (e[k] ?? '').trim();
	let gueltigAb = '';
	try {
		gueltigAb = datum(t('gueltigAb'));
	} catch {
		fehler.gueltigAb = 'Gültig ab fehlt oder ist ungültig.';
	}
	let gueltigBis: string | null = null;
	if (t('gueltigBis'))
		try {
			gueltigBis = datum(t('gueltigBis'));
			if (gueltigAb && gueltigBis < gueltigAb) fehler.gueltigBis = 'Ende liegt vor dem Beginn.';
		} catch {
			fehler.gueltigBis = 'Datum ist ungültig.';
		}
	let stundensatzCent: number | null = null;
	if (t('stundensatz'))
		try {
			stundensatzCent = parseBetragCent(t('stundensatz'));
			if (stundensatzCent < 0) fehler.stundensatz = 'Stundensatz darf nicht negativ sein.';
		} catch {
			fehler.stundensatz = 'Stundensatz ist keine gültige Zahl.';
		}
	const rhythmus = t('rhythmus') as Rhythmus;
	if (!(rhythmus in RHYTHMEN)) fehler.rhythmus = 'Bitte einen Rhythmus wählen.';
	let kontingentMinuten: number | null = null;
	try {
		kontingentMinuten = parseDauer(t('kontingent'));
	} catch (e) {
		fehler.kontingent = (e as Error).message;
	}
	const re = Number(t('rechnungsempfaengerId'));
	const werte: VereinbarungWerte = {
		gueltigAb,
		gueltigBis,
		stundensatzCent,
		rechnungsempfaengerId: Number.isInteger(re) && re > 0 ? re : null,
		rhythmus,
		umfang: t('umfang'),
		notiz: (e.notiz ?? '').trim(),
		kontingentMinuten,
		gewerblich: !t('nichtGewerblich')
	};
	return { werte, fehler, ok: Object.keys(fehler).length === 0 };
}
