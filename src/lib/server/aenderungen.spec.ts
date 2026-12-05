import { describe, expect, it } from 'vitest';
import { inline, leseAenderungen } from './aenderungen';

describe('Änderungsliste', () => {
	it('liest Versionen, Datum und mehrzeilige Punkte', () => {
		const v = leseAenderungen(`# Änderungen

Einleitung

## Unveröffentlicht

- Neu

## v0.3.1 – 13.11.2026

- **Fett** und \`code\` über
  zwei Zeilen
- <script>alert(1)</script>
`);
		expect(v.map((x) => x.version)).toEqual(['Unveröffentlicht', 'v0.3.1']);
		expect(v[1].datum).toBe('13.11.2026');
		expect(v[1].punkte[0]).toBe('<strong>Fett</strong> und <code>code</code> über zwei Zeilen');
		expect(v[1].punkte[1]).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
	});

	it('liest die echte CHANGELOG.md', () => {
		const v = leseAenderungen();
		expect(v.length).toBeGreaterThan(0);
		expect(v[0].punkte.length).toBeGreaterThan(0);
		expect(inline('a & b')).toBe('a &amp; b');
	});
});
