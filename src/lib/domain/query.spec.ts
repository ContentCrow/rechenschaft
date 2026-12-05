import { describe, expect, it } from 'vitest';
import { mitQuery } from './query.js';

describe('mitQuery', () => {
	it('setzt, ersetzt und entfernt Parameter und behält die übrigen', () => {
		expect(mitQuery('?q=muster&status=offen', { status: 'bezahlt' })).toBe(
			'?q=muster&status=bezahlt'
		);
		expect(mitQuery('?q=muster&status=offen', { status: null })).toBe('?q=muster');
		expect(mitQuery('', { zeitraum: 'jahr', periode: undefined })).toBe('?zeitraum=jahr');
	});

	it('liefert ohne Parameter nur „?“ (gleiche Seite ohne Query)', () => {
		expect(mitQuery('?status=offen', { status: null })).toBe('?');
	});

	it('kodiert Werte', () => {
		expect(mitQuery(new URLSearchParams(), { q: 'a&b c' })).toBe('?q=a%26b+c');
	});
});
