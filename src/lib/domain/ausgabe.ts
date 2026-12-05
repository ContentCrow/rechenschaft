import { formatProzent, nettoAusBruttoCent, parseBetragCent, parseProzentHs } from './geld';
import { istIsoDatum, parseDatum } from './datum';
import { istKategorie } from './datev';

export interface AusgabeWerte {
	nummer: string;
	empfaenger: string;
	beschreibung: string;
	belegdatum: string;
	zahlungsdatum: string | null;
	betragBruttoCent: number;
	steuersatzHundertstel: number;
	betragNettoCent: number;
	bemerkung: string;
	/** Art der Ausgabe (DATEV-Konto), NULL = sonstige */
	kategorie: string | null;
}

/** Übliche Sätze; andere (z. B. ausländische USt) können frei eingegeben werden. */
export const STEUERSAETZE = [1900, 700, 0];

export const steuersatzText = (hs: number) => formatProzent(hs);

function datumOderFehler(roh: string): string {
	return istIsoDatum(roh) ? roh : parseDatum(roh);
}

/** Formularwerte prüfen. Der Bruttobetrag ist führend – für Kleinunternehmer ist er die Ausgabe. */
export function validiereAusgabe(e: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	const t = (k: string) => (e[k] ?? '').trim();

	let brutto = 0;
	try {
		brutto = parseBetragCent(t('brutto'));
		if (brutto === 0) fehler.brutto = 'Betrag fehlt.';
	} catch {
		fehler.brutto = t('brutto') ? 'Betrag ist keine gültige Zahl.' : 'Betrag fehlt.';
	}
	let satz = 1900;
	try {
		satz = t('steuersatz') === '' ? 0 : parseProzentHs(t('steuersatz'));
		if (satz < 0 || satz > 10000) fehler.steuersatz = 'Steuersatz zwischen 0 und 100 %.';
	} catch {
		fehler.steuersatz = 'Steuersatz ist ungültig.';
	}
	let belegdatum = '';
	try {
		belegdatum = datumOderFehler(t('belegdatum'));
	} catch {
		fehler.belegdatum = 'Belegdatum fehlt oder ist ungültig.';
	}
	let zahlungsdatum: string | null = null;
	if (e.bezahlt === 'on') {
		try {
			zahlungsdatum = datumOderFehler(t('zahlungsdatum'));
		} catch {
			fehler.zahlungsdatum = 'Zahlungsdatum fehlt oder ist ungültig.';
		}
	}
	if (!t('empfaenger')) fehler.empfaenger = 'Zahlungsempfänger fehlt.';
	if (!t('nummer')) fehler.nummer = 'Beleg-Nr. fehlt.';

	const werte: AusgabeWerte = {
		nummer: t('nummer'),
		empfaenger: t('empfaenger'),
		beschreibung: t('beschreibung'),
		belegdatum,
		zahlungsdatum,
		betragBruttoCent: brutto,
		steuersatzHundertstel: satz,
		betragNettoCent: fehler.brutto || fehler.steuersatz ? 0 : nettoAusBruttoCent(brutto, satz),
		bemerkung: t('bemerkung'),
		kategorie: istKategorie(t('kategorie')) ? t('kategorie') : null
	};
	return { werte, fehler, ok: Object.keys(fehler).length === 0 };
}

/**
 * Text wie „Webhosting 3000 12 Monate (Netcup)“ in Beschreibung und Empfänger zerlegen –
 * so steht der Empfänger in der bisherigen EÜR-Tabelle.
 */
export function trenneEmpfaenger(text: string): { empfaenger: string; beschreibung: string } {
	const m = /^(.*\S)\s*\(([^()]+)\)\s*$/.exec(text.trim());
	if (!m) return { empfaenger: '', beschreibung: text.trim() };
	return { empfaenger: m[2].trim(), beschreibung: m[1].trim() };
}

/** Plausibilitätshinweise, die nicht blockieren. */
export function ausgabeHinweise(w: {
	belegdatum: string;
	zahlungsdatum: string | null;
	betragNettoCent: number;
}): string[] {
	const h: string[] = [];
	if (w.zahlungsdatum && w.belegdatum) {
		const tage = (Date.parse(w.zahlungsdatum) - Date.parse(w.belegdatum)) / (24 * 60 * 60 * 1000);
		if (tage < -60)
			h.push('Zahlungsdatum liegt mehr als zwei Monate vor dem Belegdatum – Tippfehler?');
		if (tage > 180)
			h.push(
				`Zahlungsdatum liegt ${Math.round(tage)} Tage nach dem Belegdatum – Tippfehler beim Jahr? Für die EÜR zählt das Zahlungsjahr.`
			);
	}
	if (w.betragNettoCent > 80000)
		h.push(
			'Über 800 € netto: Ist das eine Anschaffung, die länger als ein Jahr genutzt wird? Dann gehört sie als Anlage mit Abschreibung erfasst, nicht als Ausgabe.'
		);
	return h;
}
