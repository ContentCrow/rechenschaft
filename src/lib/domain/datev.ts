// DATEV-Export (Buchungsstapel im „DATEV-Format“, EXTF 700 / Formatversion 13).
// Kontonummern sind VORSCHLÄGE für SKR03/SKR04 – geprüft gegen den Kontenrahmen 2026 (Datensatz
// @fin.cx/chartdata), wo dort vorhanden. Maßgeblich ist der Kontenrahmen der Kanzlei; jedes Konto ist
// in den Einstellungen änderbar.

export type Skr = '03' | '04';

type Konten = Record<Skr, string>;

/** Arten von Ausgaben mit vorgeschlagenem Aufwandskonto. */
export const AUSGABEN_KATEGORIEN = {
	sonstige: { titel: 'Sonstige betriebliche Aufwendungen', konto: { '03': '4900', '04': '6300' } },
	buero: { titel: 'Bürobedarf', konto: { '03': '4930', '04': '6815' } },
	porto: { titel: 'Porto', konto: { '03': '4910', '04': '6800' } },
	telefon: { titel: 'Telefon', konto: { '03': '4920', '04': '6805' } },
	internet: { titel: 'Internet', konto: { '03': '4925', '04': '6810' } },
	software: {
		titel: 'Software, Hosting & Wartung',
		konto: { '03': '4806', '04': '6495' }
	},
	fachliteratur: { titel: 'Fachliteratur, Zeitschriften', konto: { '03': '4940', '04': '6820' } },
	fortbildung: { titel: 'Fortbildung', konto: { '03': '4945', '04': '6821' } },
	beratung: { titel: 'Rechts- und Beratungskosten', konto: { '03': '4950', '04': '6825' } },
	buchfuehrung: { titel: 'Buchführung, Steuerberatung', konto: { '03': '4955', '04': '6830' } },
	werbung: { titel: 'Werbung', konto: { '03': '4600', '04': '6600' } },
	reise: { titel: 'Reisekosten', konto: { '03': '4670', '04': '6670' } },
	bewirtung: { titel: 'Bewirtung', konto: { '03': '4650', '04': '6640' } },
	kfz: { titel: 'Fahrzeugkosten', konto: { '03': '4500', '04': '6500' } },
	versicherung: { titel: 'Versicherungen', konto: { '03': '4360', '04': '6400' } },
	geldverkehr: { titel: 'Bank- und Kontogebühren', konto: { '03': '4970', '04': '6855' } },
	miete: { titel: 'Miete', konto: { '03': '4210', '04': '6310' } },
	fremdleistung: { titel: 'Fremdleistungen', konto: { '03': '3100', '04': '5900' } }
} as const satisfies Record<string, { titel: string; konto: Konten }>;

export type AusgabenKategorie = keyof typeof AUSGABEN_KATEGORIEN;
export const istKategorie = (x: unknown): x is AusgabenKategorie =>
	typeof x === 'string' && Object.hasOwn(AUSGABEN_KATEGORIEN, x);

/** Weitere Konten des Exports. */
export const KONTEN = {
	geld: { titel: 'Geldkonto (Bank)', konto: { '03': '1200', '04': '1800' } },
	erloeseKu: {
		titel: 'Erlöse Kleinunternehmer (§ 19 UStG, ab 2026)',
		konto: { '03': '8192', '04': '4184' }
	},
	erloeseKuAlt: {
		titel: 'Erlöse Kleinunternehmer bis 2025',
		konto: { '03': '8195', '04': '4185' }
	},
	erloese19: { titel: 'Erlöse 19 % USt', konto: { '03': '8400', '04': '4400' } },
	erloese7: { titel: 'Erlöse 7 % USt', konto: { '03': '8300', '04': '4300' } },
	erloeseOhne: {
		titel: 'Erlöse ohne Automatik (steuerfrei oder anderer Satz, bitte zuordnen)',
		konto: { '03': '8200', '04': '4200' }
	},
	privatentnahme: { titel: 'Privatentnahmen', konto: { '03': '1800', '04': '2100' } },
	privateinlage: { titel: 'Privateinlagen', konto: { '03': '1890', '04': '2180' } },
	darlehen: {
		titel: 'Darlehen (Verbindlichkeiten Kreditinstitute)',
		konto: { '03': '0630', '04': '3150' }
	},
	anlage: { titel: 'Anlagen (Büroeinrichtung)', konto: { '03': '0420', '04': '0650' } },
	gwg: { titel: 'Geringwertige Wirtschaftsgüter', konto: { '03': '0480', '04': '0670' } }
} as const satisfies Record<string, { titel: string; konto: Konten }>;

export type KontoSchluessel = keyof typeof KONTEN;

export interface DatevEinstellungen {
	berater: string;
	mandant: string;
	skr: Skr;
	/** Abweichende Konten je Schlüssel (Kategorie oder KONTEN-Schlüssel). */
	konten: Record<string, string>;
}

export function datevEinstellungen(roh: unknown): DatevEinstellungen {
	const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
	const konten: Record<string, string> = {};
	if (r.konten && typeof r.konten === 'object')
		for (const [k, v] of Object.entries(r.konten as Record<string, unknown>))
			if (typeof v === 'string' && /^\d{1,9}$/.test(v)) konten[k] = v;
	return {
		berater: typeof r.berater === 'string' ? r.berater : '',
		mandant: typeof r.mandant === 'string' ? r.mandant : '',
		skr: r.skr === '04' ? '04' : '03',
		konten
	};
}

/** Fehlende Angaben für einen Export (leer = vollständig). */
export function datevFehlt(e: DatevEinstellungen): string[] {
	const f: string[] = [];
	if (!/^\d{4,7}$/.test(e.berater) || Number(e.berater) < 1001)
		f.push('Beraternummer (4–7 Ziffern, ab 1001)');
	if (!/^\d{1,5}$/.test(e.mandant) || Number(e.mandant) < 1)
		f.push('Mandantennummer (1–5 Ziffern)');
	return f;
}

export function kontoFuer(e: DatevEinstellungen, schluessel: string): string {
	if (e.konten[schluessel]) return e.konten[schluessel];
	if (istKategorie(schluessel)) return AUSGABEN_KATEGORIEN[schluessel].konto[e.skr];
	if (Object.hasOwn(KONTEN, schluessel)) return KONTEN[schluessel as KontoSchluessel].konto[e.skr];
	return AUSGABEN_KATEGORIEN.sonstige.konto[e.skr];
}

/** Erlöskonto für Kleinunternehmer je nach Jahr der Zahlung (Kontenrahmen-Änderung 2026). */
export const erloeseKuSchluessel = (jahr: number): KontoSchluessel =>
	jahr >= 2026 ? 'erloeseKu' : 'erloeseKuAlt';

// ---- Buchungsstapel schreiben ---------------------------------------------------------------

export const BUCHUNGSSTAPEL_SPALTEN = [
	'Umsatz (ohne Soll/Haben-Kz)',
	'Soll/Haben-Kennzeichen',
	'WKZ Umsatz',
	'Kurs',
	'Basis-Umsatz',
	'WKZ Basis-Umsatz',
	'Konto',
	'Gegenkonto (ohne BU-Schlüssel)',
	'BU-Schlüssel',
	'Belegdatum',
	'Belegfeld 1',
	'Belegfeld 2',
	'Skonto',
	'Buchungstext',
	'Postensperre',
	'Diverse Adressnummer',
	'Geschäftspartnerbank',
	'Sachverhalt',
	'Zinssperre',
	'Beleglink',
	...Array.from({ length: 8 }, (_, i) => [
		`Beleginfo - Art ${i + 1}`,
		`Beleginfo - Inhalt ${i + 1}`
	]).flat(),
	'KOST1 - Kostenstelle',
	'KOST2 - Kostenstelle',
	'Kost-Menge',
	'EU-Land u. UStID (Bestimmung)',
	'EU-Steuersatz (Bestimmung)',
	'Abw. Versteuerungsart',
	'Sachverhalt L+L',
	'Funktionsergänzung L+L',
	'BU 49 Hauptfunktionstyp',
	'BU 49 Hauptfunktionsnummer',
	'BU 49 Funktionsergänzung',
	...Array.from({ length: 20 }, (_, i) => [
		`Zusatzinformation - Art ${i + 1}`,
		`Zusatzinformation- Inhalt ${i + 1}`
	]).flat(),
	'Stück',
	'Gewicht',
	'Zahlweise',
	'Forderungsart',
	'Veranlagungsjahr',
	'Zugeordnete Fälligkeit',
	'Skontotyp',
	'Auftragsnummer',
	'Buchungstyp',
	'USt-Schlüssel (Anzahlungen)',
	'EU-Land (Anzahlungen)',
	'Sachverhalt L+L (Anzahlungen)',
	'EU-Steuersatz (Anzahlungen)',
	'Erlöskonto (Anzahlungen)',
	'Herkunft-Kz',
	'Buchungs GUID',
	'KOST-Datum',
	'SEPA-Mandatsreferenz',
	'Skontosperre',
	'Gesellschaftername',
	'Beteiligtennummer',
	'Identifikationsnummer',
	'Zeichnernummer',
	'Postensperre bis',
	'Bezeichnung SoBil-Sachverhalt',
	'Kennzeichen SoBil-Buchung',
	'Festschreibung',
	'Leistungsdatum',
	'Datum Zuord. Steuerperiode',
	'Fälligkeit',
	'Generalumkehr (GU)',
	'Steuersatz',
	'Land',
	'Abrechnungsreferenz',
	'BVV-Position',
	'EU-Land u. UStID (Ursprung)',
	'EU-Steuersatz (Ursprung)',
	'Abw. Skontokonto'
];

export interface Buchung {
	/** Betrag in Cent (positiv; das Vorzeichen steckt im Soll/Haben-Kennzeichen). */
	cent: number;
	/** S: Konto im Soll, H: Konto im Haben */
	seite: 'S' | 'H';
	konto: string;
	gegenkonto: string;
	/** BU-Schlüssel (z. B. 9 = 19 % Vorsteuer), leer bei Kleinunternehmern */
	bu?: string;
	/** YYYY-MM-DD */
	datum: string;
	beleg: string;
	text: string;
	/** Geschäftsvorfall, zu dem die Buchung gehört (nicht Teil des Stapels) */
	quelle?: { typ: 'rechnung' | 'ausgabe' | 'anlage' | 'finanzierung'; id: number };
}

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const text = (s: string, max: number) =>
	s
		.replace(/[\r\n\t;]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, max);
/** Belegfeld 1: nur A–Z, 0–9 und $ & % * + - /, höchstens 36 Zeichen. */
export const belegfeld = (s: string) => s.replace(/[^A-Za-z0-9$&%*+\-/]/g, '').slice(-36);
export const betrag = (cent: number) =>
	`${Math.floor(cent / 100)},${String(cent % 100).padStart(2, '0')}`;

export function buchungsstapel(
	kopf: {
		berater: string;
		mandant: string;
		skr: Skr;
		jahr: number;
		bezeichnung: string;
		erzeugt: Date;
		von?: string;
	},
	buchungen: Buchung[]
): string {
	const z = (n: number, l = 2) => String(n).padStart(l, '0');
	const e = kopf.erzeugt;
	const erzeugt = `${e.getFullYear()}${z(e.getMonth() + 1)}${z(e.getDate())}${z(e.getHours())}${z(e.getMinutes())}${z(e.getSeconds())}${z(e.getMilliseconds(), 3)}`;
	const header = [
		q('EXTF'),
		'700',
		'21',
		q('Buchungsstapel'),
		'13',
		erzeugt,
		'',
		q('RE'),
		q(text(kopf.von ?? '', 25)),
		q(''),
		kopf.berater,
		kopf.mandant,
		`${kopf.jahr}0101`,
		'4',
		`${kopf.jahr}0101`,
		`${kopf.jahr}1231`,
		q(text(kopf.bezeichnung, 30)),
		q(''),
		'1',
		'0',
		'0',
		q('EUR'),
		'',
		q(''),
		'',
		'',
		q(kopf.skr),
		'',
		'',
		q(''),
		q('')
	];
	const zeilen = [header.join(';'), BUCHUNGSSTAPEL_SPALTEN.join(';')];
	for (const b of buchungen) {
		if (b.cent <= 0) continue;
		const f: string[] = new Array(BUCHUNGSSTAPEL_SPALTEN.length).fill('');
		f[0] = betrag(b.cent);
		f[1] = q(b.seite);
		f[2] = q('EUR');
		f[6] = b.konto;
		f[7] = b.gegenkonto;
		f[8] = q(b.bu ?? '');
		f[9] = `${b.datum.slice(8, 10)}${b.datum.slice(5, 7)}`;
		f[10] = q(belegfeld(b.beleg));
		f[13] = q(text(b.text, 60));
		f[113] = '0'; // Festschreibung: nein – die Kanzlei kann noch ändern
		zeilen.push(f.join(';'));
	}
	return `${zeilen.join('\r\n')}\r\n`;
}

// ---- Windows-1252 (Zeichensatz, den DATEV erwartet) ------------------------------------------

const CP1252: Record<number, number> = {
	0x20ac: 0x80,
	0x201a: 0x82,
	0x0192: 0x83,
	0x201e: 0x84,
	0x2026: 0x85,
	0x2020: 0x86,
	0x2021: 0x87,
	0x02c6: 0x88,
	0x2030: 0x89,
	0x0160: 0x8a,
	0x2039: 0x8b,
	0x0152: 0x8c,
	0x017d: 0x8e,
	0x2018: 0x91,
	0x2019: 0x92,
	0x201c: 0x93,
	0x201d: 0x94,
	0x2022: 0x95,
	0x2013: 0x96,
	0x2014: 0x97,
	0x02dc: 0x98,
	0x2122: 0x99,
	0x0161: 0x9a,
	0x203a: 0x9b,
	0x0153: 0x9c,
	0x017e: 0x9e,
	0x0178: 0x9f
};

/** Text als Windows-1252; Zeichen ohne Entsprechung werden zu „?“. */
export function alsCp1252(s: string): Uint8Array {
	const aus: number[] = [];
	for (const z of s) {
		const c = z.codePointAt(0)!;
		aus.push(c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : (CP1252[c] ?? 0x3f));
	}
	return Uint8Array.from(aus);
}
