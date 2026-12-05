import { describe, expect, it } from 'vitest';
import { alsKlartext, bloecke, inline, inlineMitLinks } from './formatierung';

describe('Formatierung', () => {
	it('erkennt Aufzählungen mit *, - und •', () => {
		expect(bloecke('Einleitung\n* A\n- B\n• C')).toEqual([
			{ art: 'absatz', zeilen: [[{ text: 'Einleitung' }]] },
			{
				art: 'liste',
				geordnet: false,
				start: 1,
				punkte: [[{ text: 'A' }], [{ text: 'B' }], [{ text: 'C' }]]
			}
		]);
	});
	it('erkennt nummerierte Listen und Absätze', () => {
		const b = bloecke('3. Drei\n4) Vier\n\nNeuer Absatz\nZweite Zeile');
		expect(b[0]).toMatchObject({ art: 'liste', geordnet: true, start: 3 });
		expect(b[1]).toMatchObject({
			art: 'absatz',
			zeilen: [[{ text: 'Neuer Absatz' }], [{ text: 'Zweite Zeile' }]]
		});
	});
	it('fett und kursiv, ohne Zahlen oder Wörter zu zerstören', () => {
		expect(inline('**Wichtig:** bitte *beachten* und _so_')).toEqual([
			{ text: 'Wichtig:', fett: true },
			{ text: ' bitte ' },
			{ text: 'beachten', kursiv: true },
			{ text: ' und ' },
			{ text: 'so', kursiv: true }
		]);
		expect(inline('2 * 3 = 6 und datei_name_neu')).toEqual([
			{ text: '2 * 3 = 6 und datei_name_neu' }
		]);
	});
	it('HTML bleibt Text', () => {
		expect(inline('<b>x</b>')).toEqual([{ text: '<b>x</b>' }]);
	});
	it('Klartext für E-Rechnung', () => {
		expect(alsKlartext('Leistung:\n* **Punkt** A\n* Punkt B')).toBe(
			'Leistung:\n\n- Punkt A\n- Punkt B'
		);
	});
});

describe('inlineMitLinks', () => {
	const links = (t: string) =>
		inlineMitLinks(t)
			.filter((x) => x.href)
			.map((x) => [x.text, x.href]);
	it('erkennt URLs, www., E-Mail und [Text](URL)', () => {
		expect(links('siehe https://example.org/a_b_c?x=1.')).toEqual([
			['https://example.org/a_b_c?x=1', 'https://example.org/a_b_c?x=1']
		]);
		expect(links('(www.example.org)')).toEqual([['www.example.org', 'https://www.example.org']]);
		expect(links('Mail an anna@example.org, danke')).toEqual([
			['anna@example.org', 'mailto:anna@example.org']
		]);
		expect(links('[Vertrag](https://x.de/v.pdf) prüfen')).toEqual([
			['Vertrag', 'https://x.de/v.pdf']
		]);
		expect(links('https://de.wikipedia.org/wiki/Test_(Begriff)')).toEqual([
			[
				'https://de.wikipedia.org/wiki/Test_(Begriff)',
				'https://de.wikipedia.org/wiki/Test_(Begriff)'
			]
		]);
	});
	it('erlaubt nur http(s) und mailto, Formatierung außerhalb bleibt', () => {
		expect(links('[x](javascript:alert(1))')).toEqual([]);
		const t = inlineMitLinks('**wichtig** https://a.de *bald*');
		expect(t).toEqual([
			{ text: 'wichtig', fett: true },
			{ text: ' ' },
			{ text: 'https://a.de', href: 'https://a.de' },
			{ text: ' ' },
			{ text: 'bald', kursiv: true }
		]);
	});
	it('bloecke(…, true) nutzt Links, ohne Schalter nicht', () => {
		expect(JSON.stringify(bloecke('www.a.de', true))).toContain('href');
		expect(JSON.stringify(bloecke('www.a.de'))).not.toContain('href');
	});
});
