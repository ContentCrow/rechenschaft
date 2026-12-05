/**
 * Sortierung und Suche der Listen – gemeinsam für Liste (Browser) und Blättern (Server),
 * damit Vor/Zurück in der Einzelansicht genau der angezeigten Reihenfolge folgt.
 * Sortierung steht in der URL: ?sort=<spalte>&richtung=auf|ab
 */
import { kundenName, type KundeName } from './kunde';
import { FINANZIERUNGSARTEN, type FinanzierungsArt } from './euer';

export type Richtung = 'auf' | 'ab';
type Wert = string | number | null | undefined;
export type Spalten<T> = Record<string, (x: T) => Wert>;

export function sortierungAus(p: { get(name: string): string | null }) {
	return {
		sort: p.get('sort'),
		richtung: (p.get('richtung') === 'ab' ? 'ab' : 'auf') as Richtung
	};
}

const vergleich = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Stabile Sortierung; leere Werte immer ans Ende. Ohne gültige Spalte bleibt die Reihenfolge. */
export function sortiere<T>(
	liste: T[],
	spalten: Spalten<T>,
	sort: string | null,
	richtung: Richtung
): T[] {
	const f = sort ? spalten[sort] : undefined;
	if (!f) return liste;
	const faktor = richtung === 'ab' ? -1 : 1;
	return liste
		.map((x, i) => ({ x, i, w: f(x) }))
		.sort((a, b) => {
			const leerA = a.w === null || a.w === undefined || a.w === '';
			const leerB = b.w === null || b.w === undefined || b.w === '';
			if (leerA || leerB) return leerA === leerB ? a.i - b.i : leerA ? 1 : -1;
			const c =
				typeof a.w === 'number' && typeof b.w === 'number'
					? a.w - b.w
					: vergleich.compare(String(a.w), String(b.w));
			return c * faktor || a.i - b.i;
		})
		.map((e) => e.x);
}

export function sucheIn<T>(liste: T[], q: string, felder: (x: T) => Wert[]): T[] {
	const s = q.trim().toLowerCase();
	if (!s) return liste;
	const teile = s.split(/\s+/);
	return liste.filter((x) => {
		const text = felder(x)
			.filter((v) => v !== null && v !== undefined)
			.join(' ')
			.toLowerCase();
		return teile.every((t) => text.includes(t));
	});
}

// ------------------------------------------------------------------ Spalten je Liste

export const RECHNUNG_SPALTEN: Spalten<{
	nummer: string | null;
	status: string;
	kundeName: string;
	rechnungsdatum: string;
	faelligAm: string | null;
	zahlungsdatum: string | null;
	summeBruttoCent: number;
	offenCent: number;
}> = {
	nummer: (r) => r.nummer,
	status: (r) => r.status,
	kunde: (r) => r.kundeName,
	rechnungsdatum: (r) => r.rechnungsdatum,
	faellig: (r) => r.faelligAm,
	zahlungsdatum: (r) => (r.status === 'bezahlt' ? r.zahlungsdatum : null),
	betrag: (r) => r.summeBruttoCent,
	offen: (r) => r.offenCent || null
};

export const KUNDE_SPALTEN: Spalten<
	KundeName & {
		nummer: string;
		strasse: string;
		plz: string;
		ort: string;
		email: string;
		telefon: string;
		mobil: string;
	}
> = {
	nummer: (k) => k.nummer,
	name: (k) => kundenName(k),
	strasse: (k) => k.strasse,
	plz: (k) => k.plz,
	ort: (k) => k.ort,
	email: (k) => k.email,
	telefon: (k) => k.telefon || k.mobil
};

export const ARTIKEL_SPALTEN: Spalten<{
	nummer: string;
	bezeichnung: string;
	einheit?: string | null;
	preisNettoCent: number;
}> = {
	nummer: (a) => a.nummer,
	bezeichnung: (a) => a.bezeichnung,
	einheit: (a) => a.einheit,
	preis: (a) => a.preisNettoCent
};

export const AUSGABE_SPALTEN: Spalten<{
	nummer: string;
	empfaenger: string;
	beschreibung: string;
	belegdatum: string;
	zahlungsdatum: string | null;
	bemerkung: string;
	steuersatzHundertstel: number;
	betragBruttoCent: number;
}> = {
	nummer: (a) => a.nummer,
	empfaenger: (a) => a.empfaenger || a.beschreibung,
	belegdatum: (a) => a.belegdatum,
	zahlungsdatum: (a) => a.zahlungsdatum,
	bemerkung: (a) => a.bemerkung,
	ust: (a) => a.steuersatzHundertstel,
	brutto: (a) => a.betragBruttoCent
};

export const ANLAGE_SPALTEN: Spalten<{
	bezeichnung: string;
	anschaffungsdatum: string;
	methode: string;
	anschaffungskostenCent: number;
	afaJahr: number;
	restwert: number;
}> = {
	bezeichnung: (a) => a.bezeichnung,
	angeschafft: (a) => a.anschaffungsdatum,
	methode: (a) => a.methode,
	ak: (a) => a.anschaffungskostenCent,
	afa: (a) => a.afaJahr,
	restwert: (a) => a.restwert
};

export const FINANZIERUNG_SPALTEN: Spalten<{
	datum: string;
	art: FinanzierungsArt;
	beschreibung: string;
	betragCent: number;
}> = {
	datum: (f) => f.datum,
	art: (f) => FINANZIERUNGSARTEN[f.art].titel,
	beschreibung: (f) => f.beschreibung,
	betrag: (f) => FINANZIERUNGSARTEN[f.art].vorzeichen * f.betragCent
};
