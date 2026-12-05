export interface KundeName {
	typ: 'firma' | 'privat';
	firmenname: string;
	namenszusatz?: string;
	titel?: string;
	vorname: string;
	nachname: string;
}

export function kundenName(k: KundeName): string {
	if (k.typ === 'firma') return k.firmenname;
	return [k.titel, k.vorname, k.nachname].filter(Boolean).join(' ');
}

export const KUNDEN_FELDER = [
	'nummer',
	'typ',
	'firmenname',
	'namenszusatz',
	'anrede',
	'titel',
	'vorname',
	'nachname',
	'strasse',
	'plz',
	'ort',
	'land',
	'email',
	'website',
	'telefon',
	'telefon2',
	'mobil',
	'fax',
	'ustIdnr',
	'anmerkung'
] as const;
export type KundenFeld = (typeof KUNDEN_FELDER)[number];
export type KundenWerte = Omit<Record<KundenFeld, string>, 'typ'> & {
	typ: 'firma' | 'privat';
	anmerkungAnzeigen: boolean;
	zahlungsbedingungId: number | null;
	rabattHundertstel: number;
};

/** Prüft und normalisiert Formulareingaben. Gibt Werte und Fehlermeldungen je Feld zurück. */
export function validiereKunde(eingabe: Record<string, string | undefined>) {
	const w = Object.fromEntries(KUNDEN_FELDER.map((f) => [f, (eingabe[f] ?? '').trim()])) as Record<
		KundenFeld,
		string
	>;
	const fehler: Partial<Record<KundenFeld | 'rabatt', string>> = {};
	if (w.typ !== 'firma' && w.typ !== 'privat') w.typ = 'firma';
	w.land = (w.land || 'DE').toUpperCase();
	w.email = w.email.toLowerCase();
	if (!w.nummer) fehler.nummer = 'Kundennummer fehlt.';
	if (w.typ === 'firma' && !w.firmenname) fehler.firmenname = 'Firmenname fehlt.';
	if (w.typ === 'privat' && !w.nachname) fehler.nachname = 'Nachname fehlt.';
	if (w.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(w.email))
		fehler.email = 'E-Mail-Adresse ist ungültig.';
	if (!/^[A-Z]{2}$/.test(w.land)) fehler.land = 'Ländercode mit zwei Buchstaben, z. B. DE.';
	if (w.land === 'DE' && w.plz && !/^\d{5}$/.test(w.plz))
		fehler.plz = 'Deutsche PLZ hat 5 Ziffern.';
	if (w.ustIdnr) w.ustIdnr = w.ustIdnr.replace(/\s/g, '').toUpperCase();
	const rabattRoh = (eingabe.rabatt ?? '').trim().replace(',', '.').replace('%', '');
	const rabatt = rabattRoh === '' ? 0 : Math.round(Number(rabattRoh) * 100);
	if (!Number.isFinite(rabatt) || rabatt < 0 || rabatt > 10000)
		fehler.rabatt = 'Rabatt zwischen 0 und 100 %.';
	const zb = Number(eingabe.zahlungsbedingungId);
	const werte: KundenWerte = {
		...w,
		typ: w.typ as 'firma' | 'privat',
		anmerkungAnzeigen: eingabe.anmerkungAnzeigen === 'on' || eingabe.anmerkungAnzeigen === 'true',
		zahlungsbedingungId: Number.isInteger(zb) && zb > 0 ? zb : null,
		rabattHundertstel: Number.isFinite(rabatt) ? rabatt : 0
	};
	return { werte, fehler, ok: Object.keys(fehler).length === 0 };
}
