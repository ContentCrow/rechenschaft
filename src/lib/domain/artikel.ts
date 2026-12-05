import { parseBetragCent, parseProzentHs } from './geld';

export interface ArtikelWerte {
	nummer: string;
	bezeichnung: string;
	beschreibung: string;
	preisNettoCent: number;
	steuersatzHundertstel: number;
	einheitId: number | null;
	anmerkung: string;
	anmerkungAnzeigen: boolean;
}

export function validiereArtikel(e: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	const t = (k: string) => (e[k] ?? '').trim();
	let preis = 0;
	try {
		preis = t('preis') === '' ? 0 : parseBetragCent(t('preis'));
		if (preis < 0) fehler.preis = 'Preis darf nicht negativ sein.';
	} catch {
		fehler.preis = 'Preis ist keine gültige Zahl.';
	}
	let satz = 1900;
	try {
		satz = t('steuersatz') === '' ? 1900 : parseProzentHs(t('steuersatz'));
	} catch {
		fehler.steuersatz = 'Steuersatz ist ungültig.';
	}
	if (!t('nummer')) fehler.nummer = 'Artikelnummer fehlt.';
	if (!t('bezeichnung')) fehler.bezeichnung = 'Bezeichnung fehlt.';
	const einheit = Number(t('einheitId'));
	const werte: ArtikelWerte = {
		nummer: t('nummer'),
		bezeichnung: t('bezeichnung'),
		beschreibung: (e.beschreibung ?? '').trimEnd(),
		preisNettoCent: preis,
		steuersatzHundertstel: satz,
		einheitId: Number.isInteger(einheit) && einheit > 0 ? einheit : null,
		anmerkung: t('anmerkung'),
		anmerkungAnzeigen: e.anmerkungAnzeigen === 'on'
	};
	return { werte, fehler, ok: Object.keys(fehler).length === 0 };
}
