import { parseDatum } from '../datum';
import type { Zelle } from './invoizKunden';

// ------------------------------------------------------------------ Rechnungsliste (.xlsx)

export interface TabellenZeile {
	zeile: number;
	nummer: string;
	status: 'offen' | 'bezahlt' | 'storniert' | 'entwurf' | 'unbekannt';
	statusRoh: string;
	kunde: string;
	kundennummer: string;
	rechnungsdatum: string;
	faelligAm: string | null;
	bruttoCent: number;
	offenCent: number;
	fehler: string[];
}

const SPALTEN: Record<string, keyof TabellenZeile | 'brutto' | 'offen'> = {
	nr: 'nummer',
	rechnungsnummer: 'nummer',
	status: 'statusRoh',
	kunde: 'kunde',
	kundennummer: 'kundennummer',
	'kunden-nr.': 'kundennummer',
	rechnungsdatum: 'rechnungsdatum',
	fälligkeitsdatum: 'faelligAm',
	brutto: 'brutto',
	'offener betrag': 'offen'
};

const text = (z: Zelle) =>
	z === null || z === undefined
		? ''
		: z instanceof Date
			? z.toISOString().slice(0, 10)
			: String(z).trim();

function datum(z: Zelle): string {
	if (z instanceof Date)
		return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`;
	return parseDatum(text(z));
}

function cent(z: Zelle): number {
	if (typeof z === 'number') return Math.round(z * 100);
	const s = text(z).replace(/\s|€/g, '');
	if (s === '') return 0;
	const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
	if (!Number.isFinite(n)) throw new Error(`Betrag „${text(z)}“ ist ungültig`);
	return Math.round(n * 100);
}

const STATUS: Record<string, TabellenZeile['status']> = {
	offen: 'offen',
	bezahlt: 'bezahlt',
	storniert: 'storniert',
	entwurf: 'entwurf',
	überfällig: 'offen',
	angemahnt: 'offen',
	teilbezahlt: 'offen'
};

export function parseInvoizRechnungsliste(tabelle: Zelle[][]) {
	if (tabelle.length === 0) throw new Error('Die Tabelle ist leer.');
	const kopf = tabelle[0].map((k) => SPALTEN[text(k).toLowerCase()]);
	for (const pflicht of ['nummer', 'statusRoh', 'rechnungsdatum', 'brutto'] as const)
		if (!kopf.includes(pflicht))
			throw new Error(
				'Spalten „Nr“, „Status“, „Rechnungsdatum“ und „Brutto“ nicht gefunden – ist das eine Rechnungsliste aus invoiz?'
			);
	const zeilen: TabellenZeile[] = [];
	tabelle.slice(1).forEach((r, i) => {
		if (r.every((z) => text(z) === '')) return;
		const wert = (feld: string) => r[kopf.indexOf(feld as never)];
		const fehler: string[] = [];
		const z: TabellenZeile = {
			zeile: i + 2,
			nummer: text(wert('nummer')),
			statusRoh: text(wert('statusRoh')),
			status: 'unbekannt',
			kunde: text(wert('kunde')).replace(/\s+/g, ' '),
			kundennummer: kopf.includes('kundennummer') ? text(wert('kundennummer')) : '',
			rechnungsdatum: '',
			faelligAm: null,
			bruttoCent: 0,
			offenCent: 0,
			fehler
		};
		z.status = STATUS[z.statusRoh.toLowerCase()] ?? 'unbekannt';
		if (!z.nummer) fehler.push('Rechnungsnummer fehlt.');
		if (z.status === 'unbekannt') fehler.push(`Unbekannter Status „${z.statusRoh}“.`);
		try {
			z.rechnungsdatum = datum(wert('rechnungsdatum'));
		} catch {
			fehler.push('Rechnungsdatum ist ungültig.');
		}
		try {
			const f = wert('faelligAm');
			z.faelligAm = text(f) ? datum(f) : null;
		} catch {
			fehler.push('Fälligkeitsdatum ist ungültig.');
		}
		try {
			z.bruttoCent = cent(wert('brutto'));
			z.offenCent = kopf.includes('offen')
				? cent(wert('offen'))
				: z.status === 'offen'
					? z.bruttoCent
					: 0;
		} catch (e) {
			fehler.push((e as Error).message);
		}
		zeilen.push(z);
	});
	return zeilen;
}

// ------------------------------------------------------------------ PDF-Text

export interface PdfDaten {
	nummer: string | null;
	kundennummer: string | null;
	rechnungsdatum: string | null;
	storno: boolean;
	stornoZu: string | null;
	bruttoCent: number | null;
}

/** Wertet die Textzeilen (von oben nach unten) einer invoiz-Rechnung oder -Stornorechnung aus. */
export function parseInvoizPdfText(zeilen: string[]): PdfDaten {
	let nummer: string | null = null;
	let stornoZu: string | null = null;
	let kundennummer: string | null = null;
	let rechnungsdatum: string | null = null;
	let bruttoCent: number | null = null;
	let titelStorno = false;
	for (const z of zeilen) {
		const zur = /zur Rechnungs-Nr\.?\s*([\w\-/]+)/i.exec(z);
		if (zur) {
			stornoZu ??= zur[1];
			continue;
		}
		const nr = /Rechnungs-Nr\.\s+([\w\-/]+)\s*$/.exec(z);
		if (nr && !nummer) nummer = nr[1];
		const kn = /Kunden-Nr\.\s+(\S+)\s*$/.exec(z);
		if (kn && !kundennummer) kundennummer = kn[1];
		const d = /Rechnungsdatum\s+(\d{1,2}\.\d{1,2}\.\d{4})/.exec(z);
		if (d && !rechnungsdatum) {
			try {
				rechnungsdatum = parseDatum(d[1]);
			} catch {
				/* ignorieren */
			}
		}
		if (/^\s*Stornorechnung\s*$/.test(z)) titelStorno = true;
		const g = /^\s*Gesamt\s+(-?[\d.]+,\d{2})\s*€/.exec(z);
		if (g) bruttoCent = Math.round(Number(g[1].replace(/\./g, '').replace(',', '.')) * 100);
	}
	const storno = titelStorno || Boolean(nummer?.endsWith('-S'));
	if (storno && !stornoZu && nummer?.endsWith('-S')) stornoZu = nummer.slice(0, -2);
	return { nummer, kundennummer, rechnungsdatum, storno, stornoZu, bruttoCent };
}

/** Rechnungsnummer aus dem Dateinamen, falls der PDF-Text nicht lesbar ist (z. B. „Rechnung_0088.pdf“). */
export function nummerAusDateiname(name: string): { nummer: string; storno: boolean } | null {
	const m = /(\d{3,})(-S)?(?=[^\d]*\.pdf$)/i.exec(name);
	if (!m) return null;
	return { nummer: m[1] + (m[2] ? '-S' : ''), storno: Boolean(m[2]) || /storno/i.test(name) };
}
