import { describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { fehlerprotokoll } from './db/schema';
import {
	fehlertext,
	leseProtokoll,
	MAX_EINTRAEGE,
	protokollAlsText,
	protokolliere
} from './protokoll';

describe('Fehlerprotokoll', () => {
	it('schreibt Einträge und liest die neuesten in zeitlicher Folge', () => {
		const db = oeffneDatenbank(':memory:');
		protokolliere(db, {
			quelle: 'server',
			pfad: 'GET /rechnungen/1',
			status: 500,
			meldung: 'erster'
		});
		protokolliere(db, { quelle: 'oberflaeche', pfad: '/kunden', meldung: 'zweiter' });
		const zeilen = leseProtokoll(db, { hoechstens: 10 });
		expect(zeilen.map((z) => [z.quelle, z.meldung, z.status])).toEqual([
			['server', 'erster', 500],
			['oberflaeche', 'zweiter', 0]
		]);
		expect(leseProtokoll(db, { hoechstens: 1 }).map((z) => z.meldung)).toEqual(['zweiter']);
	});

	it('begrenzt Anzahl und Länge und kennt nur bekannte Quellen', () => {
		const db = oeffneDatenbank(':memory:');
		for (let i = 0; i < MAX_EINTRAEGE + 20; i++)
			protokolliere(db, { quelle: 'server', meldung: `Fehler ${i}` });
		protokolliere(db, { quelle: 'erfunden' as 'server', meldung: 'x'.repeat(10_000) });
		const alle = db.select().from(fehlerprotokoll).all();
		expect(alle.length).toBe(MAX_EINTRAEGE);
		expect(alle.some((z) => z.meldung === 'Fehler 0')).toBe(false);
		expect(alle.at(-1)!.meldung.length).toBe(4000);
		expect(alle.at(-1)!.quelle).toBe('server');
	});

	it('lässt Einträge älter als die Frist weg', () => {
		const db = oeffneDatenbank(':memory:');
		db.insert(fehlerprotokoll)
			.values({ zeit: new Date(Date.now() - 40 * 86_400_000), pfad: '', status: 0, meldung: 'alt' })
			.run();
		protokolliere(db, { quelle: 'server', meldung: 'neu' });
		expect(leseProtokoll(db).map((z) => z.meldung)).toEqual(['neu']);
	});

	it('fasst gleiche Fehler hintereinander zusammen', () => {
		const db = oeffneDatenbank(':memory:');
		for (let i = 0; i < 3; i++) protokolliere(db, { quelle: 'aktualisierung', meldung: 'offline' });
		protokolliere(db, {
			quelle: 'server',
			pfad: 'POST /x',
			status: 500,
			meldung: 'Error: a\n    at b'
		});
		const text = protokollAlsText(leseProtokoll(db));
		expect(text).toMatch(
			/aktualisierung {2}\(3×\)\n {4}offline\n\n.* server {2}500 {2}POST \/x\n {4}Error: a\n {8}at b$/
		);
	});

	it('fehlertext mit Ursache', () => {
		const e = new Error('außen', { cause: new TypeError('innen') });
		expect(fehlertext(e)).toMatch(/^Error: außen[\s\S]*Ursache: TypeError: innen/);
		expect(fehlertext('nur Text')).toBe('nur Text');
	});
});
