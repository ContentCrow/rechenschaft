/**
 * Minimaler XLSX-Schreiber (Office Open XML) – genug für Tabellen mit Formeln, Zahlenformaten,
 * fetter Schrift, Rahmenlinien und Spaltenbreiten. Texte als Inline-Strings, Formeln mit
 * zwischengespeichertem Wert; Excel rechnet beim Öffnen neu (fullCalcOnLoad).
 */
import { erzeugeZip } from './zip';

export interface Stil {
	fett?: boolean;
	kursiv?: boolean;
	groesse?: number;
	/** ARGB, z. B. FF00B050 */
	farbe?: string;
	format?: string;
	ausrichtung?: 'links' | 'rechts';
	umbruch?: boolean;
	oben?: boolean;
	rahmen?: 'unten' | 'summe' | 'ergebnis';
}

export type Wert =
	| string
	| number
	| null
	| undefined
	| { formel: string; wert?: number | string }
	| { datum: string };

export interface Zelle {
	w: Wert;
	s?: Stil;
}

export interface Blatt {
	name: string;
	/** Spaltenbreiten in Zeichen, ab Spalte A. */
	breiten?: number[];
	/** Zeilen ab Zeile 1, Zellen ab Spalte A. */
	zeilen: (Zelle | Wert)[][];
	verbinden?: string[];
	gitternetz?: boolean;
	/** Zeilen oberhalb bleiben beim Scrollen stehen. */
	fixiereBisZeile?: number;
	/** Druck im Hochformat (Standard: quer, auf Seitenbreite angepasst). */
	hochformat?: boolean;
}

export const spalte = (i: number): string =>
	(i >= 26 ? spalte(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

const xml = (s: string) =>
	s
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		// in XML 1.0 unzulässige Steuerzeichen entfernen
		// eslint-disable-next-line no-control-regex -- genau diese Zeichen sollen entfernt werden
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

/** ISO-Datum → Excel-Seriennummer (1900-System). */
export function excelDatum(iso: string): number {
	const [y, m, d] = iso.split('-').map(Number);
	return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

const istZelle = (x: Zelle | Wert): x is Zelle => typeof x === 'object' && x !== null && 'w' in x;

class Stile {
	formate: string[] = [];
	schriften: string[] = [];
	rahmen = ['none', 'unten', 'summe', 'ergebnis'];
	xfs: string[] = [];
	private schluessel = new Map<string, number>();

	constructor() {
		this.id({});
	}

	private formatId(f?: string) {
		if (!f) return 0;
		const eingebaut: Record<string, number> = { '0': 1, '0.00': 2, '0%': 9, '0.00%': 10 };
		if (f in eingebaut) return eingebaut[f];
		let i = this.formate.indexOf(f);
		if (i < 0) i = this.formate.push(f) - 1;
		return 164 + i;
	}

	private schriftId(s: Stil) {
		const f = `<font>${s.fett ? '<b/>' : ''}${s.kursiv ? '<i/>' : ''}<sz val="${s.groesse ?? 11}"/>${
			s.farbe ? `<color rgb="${s.farbe}"/>` : '<color theme="1"/>'
		}<name val="Calibri"/><family val="2"/><scheme val="minor"/></font>`;
		let i = this.schriften.indexOf(f);
		if (i < 0) i = this.schriften.push(f) - 1;
		return i;
	}

	id(s: Stil): number {
		const k = JSON.stringify(s);
		const vorhanden = this.schluessel.get(k);
		if (vorhanden !== undefined) return vorhanden;
		const ausrichtung =
			s.ausrichtung || s.umbruch || s.oben
				? `<alignment${s.ausrichtung === 'rechts' ? ' horizontal="right"' : s.ausrichtung === 'links' ? ' horizontal="left"' : ''}${s.oben ? ' vertical="top"' : ''}${s.umbruch ? ' wrapText="1"' : ''}/>`
				: '';
		const rahmen = s.rahmen ? this.rahmen.indexOf(s.rahmen) : 0;
		const fmt = this.formatId(s.format);
		this.xfs.push(
			`<xf numFmtId="${fmt}" fontId="${this.schriftId(s)}" fillId="0" borderId="${rahmen}" xfId="0"${fmt ? ' applyNumberFormat="1"' : ''} applyFont="1"${rahmen ? ' applyBorder="1"' : ''}${ausrichtung ? ` applyAlignment="1">${ausrichtung}</xf>` : '/>'}`
		);
		const id = this.xfs.length - 1;
		this.schluessel.set(k, id);
		return id;
	}

	xml() {
		const rahmenXml = [
			'<border><left/><right/><top/><bottom/><diagonal/></border>',
			'<border><left/><right/><top/><bottom style="thin"><color indexed="64"/></bottom><diagonal/></border>',
			'<border><left/><right/><top style="thin"><color indexed="64"/></top><bottom/><diagonal/></border>',
			'<border><left/><right/><top style="thin"><color indexed="64"/></top><bottom style="double"><color indexed="64"/></bottom><diagonal/></border>'
		];
		return (
			'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
			'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
			(this.formate.length
				? `<numFmts count="${this.formate.length}">${this.formate
						.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`)
						.join('')}</numFmts>`
				: '') +
			`<fonts count="${this.schriften.length}">${this.schriften.join('')}</fonts>` +
			'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
			`<borders count="${rahmenXml.length}">${rahmenXml.join('')}</borders>` +
			'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
			`<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
			'<cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles>' +
			'</styleSheet>'
		);
	}
}

const DATUM_FORMAT = 'dd.mm.yyyy';

function blattXml(b: Blatt, stile: Stile, aktiv: boolean) {
	const zeilen = b.zeilen
		.map((zeile, zi) => {
			const zellen = zeile
				.map((roh, si) => {
					const z: Zelle = istZelle(roh) ? roh : { w: roh };
					const ref = `${spalte(si)}${zi + 1}`;
					const w = z.w;
					let stil = z.s ?? {};
					if (w && typeof w === 'object' && 'datum' in w)
						stil = { ...stil, format: stil.format ?? DATUM_FORMAT };
					const s = stile.id(stil);
					const sAttr = s ? ` s="${s}"` : '';
					if (w === null || w === undefined || w === '') return s ? `<c r="${ref}"${sAttr}/>` : '';
					if (typeof w === 'number') return `<c r="${ref}"${sAttr}><v>${w}</v></c>`;
					if (typeof w === 'string')
						return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${xml(w)}</t></is></c>`;
					if ('datum' in w) return `<c r="${ref}"${sAttr}><v>${excelDatum(w.datum)}</v></c>`;
					const cache =
						w.wert === undefined
							? ''
							: typeof w.wert === 'number'
								? `<v>${w.wert}</v>`
								: `<v>${xml(w.wert)}</v>`;
					return `<c r="${ref}"${sAttr}${typeof w.wert === 'string' ? ' t="str"' : ''}><f>${xml(w.formel)}</f>${cache}</c>`;
				})
				.join('');
			return zellen ? `<row r="${zi + 1}">${zellen}</row>` : '';
		})
		.join('');
	const fix = b.fixiereBisZeile
		? `<pane ySplit="${b.fixiereBisZeile}" topLeftCell="A${b.fixiereBisZeile + 1}" activePane="bottomLeft" state="frozen"/>`
		: '';
	const ansicht = `<sheetViews><sheetView${b.gitternetz === false ? ' showGridLines="0"' : ''}${aktiv ? ' tabSelected="1"' : ''} workbookViewId="0">${fix}</sheetView></sheetViews>`;
	const spalten = b.breiten?.length
		? `<cols>${b.breiten.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
		: '';
	const verbunden = b.verbinden?.length
		? `<mergeCells count="${b.verbinden.length}">${b.verbinden.map((r) => `<mergeCell ref="${r}"/>`).join('')}</mergeCells>`
		: '';
	return (
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
		'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
		// Druck: auf Seitenbreite verkleinern
		'<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
		`${ansicht}<sheetFormatPr defaultRowHeight="14.4"/>${spalten}<sheetData>${zeilen}</sheetData>${verbunden}` +
		'<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
		`<pageSetup paperSize="9" orientation="${b.hochformat ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/>` +
		'</worksheet>'
	);
}

export function erzeugeXlsx(blaetter: Blatt[], opts: { aktiv?: number } = {}): Buffer {
	const aktiv = opts.aktiv ?? 0;
	const stile = new Stile();
	const blattDateien = blaetter.map((b, i) => blattXml(b, stile, i === aktiv));
	const namen = blaetter.map((b) => b.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
	const t = (s: string) => Buffer.from(s, 'utf8');
	const datum = new Date();
	return erzeugeZip([
		{
			name: '[Content_Types].xml',
			datum,
			inhalt: t(
				'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
					blaetter
						.map(
							(_, i) =>
								`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
						)
						.join('') +
					'</Types>'
			)
		},
		{
			name: '_rels/.rels',
			datum,
			inhalt: t(
				'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
			)
		},
		{
			name: 'xl/workbook.xml',
			datum,
			inhalt: t(
				'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
					`<bookViews><workbookView activeTab="${aktiv}"/></bookViews><sheets>` +
					namen
						.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
						.join('') +
					'</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'
			)
		},
		{
			name: 'xl/_rels/workbook.xml.rels',
			datum,
			inhalt: t(
				'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
					blaetter
						.map(
							(_, i) =>
								`<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
						)
						.join('') +
					`<Relationship Id="rId${blaetter.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
			)
		},
		...blattDateien.map((x, i) => ({
			name: `xl/worksheets/sheet${i + 1}.xml`,
			datum,
			inhalt: t(x)
		})),
		{ name: 'xl/styles.xml', datum, inhalt: t(stile.xml()) }
	]);
}
