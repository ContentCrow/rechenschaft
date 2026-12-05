import { expect, it } from 'vitest';
import { faelligkeit, zahlungstext } from './zahlungsbedingung';

it('berechnet Fälligkeit als Rechnungsdatum + Tage', () => {
	expect(faelligkeit({ art: 'tage', tage: 14, textVorlage: '' }, '2026-10-31')).toBe('2026-11-14');
	expect(faelligkeit({ art: 'keine', tage: 0, textVorlage: '' }, '2026-10-31')).toBeNull();
});

it('erzeugt Text mit Platzhaltern', () => {
	const t = zahlungstext(
		{
			art: 'tage',
			tage: 14,
			textVorlage: 'Bitte innerhalb von {zahlungsziel_tage} Tagen (bis {faelligkeit}) überweisen.'
		},
		'2026-10-31'
	);
	expect(t).toBe('Bitte innerhalb von 14 Tagen (bis 14.11.2026) überweisen.');
});
