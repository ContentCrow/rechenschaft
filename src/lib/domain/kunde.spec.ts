import { expect, it } from 'vitest';
import { kundenName, validiereKunde } from './kunde';

it('baut Anzeigenamen', () => {
	expect(
		kundenName({ typ: 'firma', firmenname: 'Beispiel Kultur gGmbH', vorname: '', nachname: '' })
	).toBe('Beispiel Kultur gGmbH');
	expect(
		kundenName({
			typ: 'privat',
			firmenname: '',
			titel: 'Dr.',
			vorname: 'Erika',
			nachname: 'Muster'
		})
	).toBe('Dr. Erika Muster');
});

it('validiert Pflichtfelder und normalisiert', () => {
	const r = validiereKunde({
		nummer: '10032',
		typ: 'firma',
		firmenname: '  Test GmbH ',
		plz: '1234',
		email: 'A@EXAMPLE.ORG',
		land: 'de',
		rabatt: '5,5'
	});
	expect(r.ok).toBe(false);
	expect(r.fehler.plz).toBeDefined();
	expect(r.werte.firmenname).toBe('Test GmbH');
	expect(r.werte.email).toBe('a@example.org');
	expect(r.werte.land).toBe('DE');
	expect(r.werte.rabattHundertstel).toBe(550);
	expect(
		validiereKunde({ nummer: '1', typ: 'privat', nachname: 'Muster', land: 'AT', plz: '1010' }).ok
	).toBe(true);
});
