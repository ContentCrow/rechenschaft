import { expect, it } from 'vitest';
import { fuerAlle, idsAus } from './sammel';

it('führt je ID aus, überspringt fremde und sammelt Fehler', () => {
	const f = new FormData();
	for (const v of ['1', '2', '2', '3', 'x', '-4']) f.append('id', v);
	expect(idsAus(f)).toEqual([1, 2, 3]);
	const r = fuerAlle(
		'loeschen',
		[1, 2, 3],
		(id) => (id === 3 ? null : `Nr. ${id}`),
		(id) => {
			if (id === 2) throw new Error('hat Rechnungen');
		}
	);
	expect(r).toEqual({
		aktion: 'loeschen',
		erledigt: 1,
		fehler: [{ name: 'Nr. 2', grund: 'hat Rechnungen' }]
	});
});
