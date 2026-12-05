import { expect, it } from 'vitest';
import { ersetzePlatzhalter } from './platzhalter';

it('ersetzt bekannte und lässt unbekannte stehen', () => {
	expect(
		ersetzePlatzhalter('Zahlbar bis {faelligkeit}, Nr. {rechnung_nr} {unbekannt}', {
			faelligkeit: '14.11.2026',
			rechnung_nr: '0089'
		})
	).toBe('Zahlbar bis 14.11.2026, Nr. 0089 {unbekannt}');
});

import { vorschauSegmente } from './platzhalter';

it('zerlegt Text für die Vorschau', () => {
	expect(vorschauSegmente('Nr. {rechnung_nr} bis {x}.', { rechnung_nr: '0089' })).toEqual([
		{ text: 'Nr. ', platzhalter: false, bekannt: true },
		{ text: '0089', platzhalter: true, bekannt: true },
		{ text: ' bis ', platzhalter: false, bekannt: true },
		{ text: '{x}', platzhalter: true, bekannt: false },
		{ text: '.', platzhalter: false, bekannt: true }
	]);
});
