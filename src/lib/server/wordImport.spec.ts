import { describe, expect, it } from 'vitest';
import { erzeugeZip } from './zip';
import { datumAmAnfang, leseDocx, ordneZu } from './wordImport';

const p = (inhalt: string, opts: { stil?: string; fett?: boolean; liste?: boolean } = {}) =>
	`<w:p>${opts.stil || opts.liste ? `<w:pPr>${opts.stil ? `<w:pStyle w:val="${opts.stil}"/>` : ''}${opts.liste ? '<w:numPr><w:ilvl w:val="0"/></w:numPr>' : ''}</w:pPr>` : ''}<w:r>${opts.fett ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${inhalt}</w:t></w:r></w:p>`;
const checkbox = (text: string, an: boolean) =>
	`<w:p><w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="${an ? 1 : 0}"/></w14:checkbox></w:sdtPr><w:sdtContent><w:r><w:t>${an ? '☒' : '☐'}</w:t></w:r></w:sdtContent></w:sdt><w:r><w:t xml:space="preserve"> ${text}</w:t></w:r></w:p>`;

function docx(absaetze: string[]) {
	const xml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="w" xmlns:w14="w14"><w:body>${absaetze.join('')}</w:body></w:document>`;
	return erzeugeZip([{ name: 'word/document.xml', inhalt: Buffer.from(xml, 'utf8') }]);
}

describe('Word-Import', () => {
	const datei = docx([
		p('Steffy Claas', { stil: 'berschrift1' }),
		p('12.03.2025: Stundensatz 60 € vereinbart'),
		p('Rechnung &amp; Abrechnung monatlich'),
		p('Zweiter Punkt', { liste: true }),
		p('1.9.25 – ab Oktober quartalsweise'),
		checkbox('Rechnung Q3 schreiben', false),
		checkbox('Unterlagen geschickt', true),
		p('Kunde 10027', { fett: true }),
		p('2025-11-02 Telefonat'),
		p('[x] Erledigtes aus Text'),
		p('Allgemeines', { stil: 'Heading1' }),
		p('Notiz ohne Kunde und Datum')
	]);
	const kunden = [
		{ id: 1, name: 'Steffy Claas', nummer: '10000' },
		{ id: 2, name: 'Beispiel Kulturgemeinschaft gGmbH', nummer: '10027' }
	];

	it('liest Absätze, Überschriften, Listen und Kontrollkästchen', () => {
		const a = leseDocx(datei);
		expect(a[0]).toMatchObject({ text: 'Steffy Claas', ueberschrift: true });
		expect(a[2].text).toBe('Rechnung & Abrechnung monatlich');
		expect(a[3]).toMatchObject({ liste: true });
		expect(a[5]).toMatchObject({ text: 'Rechnung Q3 schreiben', checkbox: 'offen' });
		expect(a[6]).toMatchObject({ checkbox: 'erledigt' });
		expect(a[7]).toMatchObject({ ueberschrift: true });
		expect(a[9]).toMatchObject({ text: 'Erledigtes aus Text', checkbox: 'erledigt' });
	});

	it('ordnet Kunden, Datum und Typ zu', () => {
		const e = ordneZu(leseDocx(datei), kunden);
		expect(e.map((x) => [x.typ, x.kundeId, x.datum, x.text])).toEqual([
			[
				'notiz',
				1,
				'2025-03-12',
				'Stundensatz 60 € vereinbart\nRechnung & Abrechnung monatlich\n• Zweiter Punkt'
			],
			['notiz', 1, '2025-09-01', 'ab Oktober quartalsweise'],
			['todo', 1, null, 'Rechnung Q3 schreiben'],
			['todo', 1, null, 'Unterlagen geschickt'],
			['notiz', 2, '2025-11-02', 'Telefonat'],
			['todo', 2, null, 'Erledigtes aus Text'],
			['notiz', null, null, 'Notiz ohne Kunde und Datum']
		]);
		expect(e[3].erledigt).toBe(true);
	});

	it('erkennt Datumsformate', () => {
		expect(datumAmAnfang('31.12.24: x')).toEqual({ datum: '2024-12-31', rest: 'x' });
		expect(datumAmAnfang('31.02.2024 x')).toBeNull();
		expect(datumAmAnfang('Am 3.4.2025')).toBeNull();
	});

	it('übersteht ungültige Zeichennummern und Sonderzeichen in Kundennummern', () => {
		const a = leseDocx(docx([p('Kaputt &#x110000; und &#99999999; aber &#252;')]));
		expect(a[0].text).toBe('Kaputt \ufffd und \ufffd aber ü');
		const e = ordneZu(leseDocx(docx([p('Kunde K(1', { fett: true }), p('Notiz')])), [
			{ id: 7, name: 'Beispiel GmbH', nummer: 'K(1' },
			{ id: 8, name: 'Muster GmbH', nummer: '.*' }
		]);
		expect(e[0].kundeId).toBe(7);
	});
});
