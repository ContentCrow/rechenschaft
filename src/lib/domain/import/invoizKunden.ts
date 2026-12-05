import { validiereKunde, type KundenWerte } from '../kunde';

export type Zelle = string | number | boolean | Date | null | undefined;

/** Spaltennamen aus dem invoiz-Export (auch bei „Alle Spalten“) → unsere Felder. */
const SPALTEN: Record<string, keyof KundenWerte | 'name' | 'typRoh'> = {
	nr: 'nummer',
	kundennummer: 'nummer',
	'kunden-nr.': 'nummer',
	typ: 'typRoh',
	name: 'name',
	straße: 'strasse',
	strasse: 'strasse',
	plz: 'plz',
	stadt: 'ort',
	ort: 'ort',
	land: 'land',
	'e-mail': 'email',
	email: 'email',
	telefon: 'telefon',
	mobil: 'mobil',
	mobiltelefon: 'mobil',
	fax: 'fax',
	website: 'website',
	webseite: 'website'
};

const LAENDER: Record<string, string> = { deutschland: 'DE', österreich: 'AT', schweiz: 'CH' };

export interface ImportZeile {
	zeile: number;
	werte: KundenWerte;
	fehler: string[];
	hinweise: string[];
}

function text(z: Zelle): string {
	if (z === null || z === undefined) return '';
	if (z instanceof Date) return z.toISOString().slice(0, 10);
	return String(z).trim();
}

/** Liest die Tabelle „Kundenliste“ aus invoiz. Erste Zeile = Spaltenköpfe. */
export function parseInvoizKunden(tabelle: Zelle[][]) {
	if (tabelle.length === 0) throw new Error('Die Datei enthält keine Daten.');
	const kopf = tabelle[0].map((k) => SPALTEN[text(k).toLowerCase()]);
	if (!kopf.includes('nummer') || !kopf.includes('name')) {
		throw new Error(
			'Spalten „Nr“ und „Name“ nicht gefunden – ist das eine Kundenliste aus invoiz?'
		);
	}
	const unbekannt = tabelle[0]
		.filter((_, i) => !kopf[i])
		.map(text)
		.filter(Boolean);
	const zeilen: ImportZeile[] = [];
	tabelle.slice(1).forEach((r, i) => {
		if (r.every((z) => text(z) === '')) return;
		const roh: Record<string, string> = {};
		kopf.forEach((feld, j) => {
			if (feld) roh[feld] = text(r[j]);
		});
		const hinweise: string[] = [];
		const typ = /privat/i.test(roh.typRoh ?? '') ? 'privat' : 'firma';
		const eingabe: Record<string, string> = {
			...roh,
			typ,
			land: roh.land ? (LAENDER[roh.land.toLowerCase()] ?? roh.land) : 'DE'
		};
		if (typ === 'firma') {
			eingabe.firmenname = roh.name;
		} else {
			const teile = roh.name.split(/\s+/);
			eingabe.nachname = teile.pop() ?? '';
			eingabe.vorname = teile.join(' ');
			if (teile.length > 1) hinweise.push('Vor-/Nachname automatisch getrennt – bitte prüfen.');
		}
		// Excel speichert PLZ als Zahl → führende Null kann fehlen
		if (eingabe.land === 'DE' && /^\d{4}$/.test(eingabe.plz ?? '')) {
			eingabe.plz = eingabe.plz.padStart(5, '0');
			hinweise.push('PLZ um führende 0 ergänzt.');
		}
		const r2 = validiereKunde(eingabe);
		zeilen.push({
			zeile: i + 2,
			werte: r2.werte,
			fehler: Object.values(r2.fehler).filter((x): x is string => !!x),
			hinweise
		});
	});
	const nummern = new Map<string, number>();
	for (const z of zeilen) nummern.set(z.werte.nummer, (nummern.get(z.werte.nummer) ?? 0) + 1);
	for (const z of zeilen)
		if ((nummern.get(z.werte.nummer) ?? 0) > 1)
			z.fehler.push(`Kundennummer ${z.werte.nummer} kommt mehrfach vor.`);
	return { zeilen, unbekannteSpalten: unbekannt };
}
