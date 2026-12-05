import { expect, it } from 'vitest';
import { formatIban, istGueltigeIban, validiereFirma } from './einstellungen';

it('prüft IBAN', () => {
	expect(istGueltigeIban('DE89 3704 0044 0532 0130 00')).toBe(true);
	expect(istGueltigeIban('DE89 3704 0044 0532 0130 01')).toBe(false);
	expect(formatIban('de89370400440532013000')).toBe('DE89 3704 0044 0532 0130 00');
});

it('validiert Firmendaten', () => {
	expect(validiereFirma({ name: '' }).fehler.name).toBeDefined();
	expect(validiereFirma({ name: 'X', bic: 'cobadeffxxx' }).werte.bic).toBe('COBADEFFXXX');
});
