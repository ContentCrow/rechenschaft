import { describe, expect, it } from 'vitest';
import { passtZu, sortiereAblage } from './ablage';

const d = (name: string, type = '') => ({ name, type });

describe('Ablagefeld: Dateien prüfen', () => {
	it('prüft Endungen, MIME-Typen und Platzhalter', () => {
		expect(passtZu(d('Beleg.PDF'), '.pdf,.jpg')).toBe(true);
		expect(passtZu(d('beleg', 'application/pdf'), '.pdf,application/pdf')).toBe(true);
		expect(passtZu(d('foto.heic', 'image/heic'), 'image/*')).toBe(true);
		expect(passtZu(d('notiz.docx'), '.pdf,.jpg')).toBe(false);
		expect(passtZu(d('egal.bin'), '')).toBe(true);
	});

	it('nimmt bei Einzelauswahl nur die erste passende Datei', () => {
		const r = sortiereAblage([d('a.txt'), d('b.zip'), d('c.zip')], '.zip', false);
		expect(r).toEqual({ passend: [d('b.zip')], abgelehnt: ['a.txt'], zuViele: true });
		expect(sortiereAblage([d('b.zip'), d('c.zip')], '.zip', true).passend).toHaveLength(2);
	});
});
