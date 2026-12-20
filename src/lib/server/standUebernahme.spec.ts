import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync
} from 'node:fs';
import { renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	bereiteVor,
	bestaetige,
	merkeRueckkehrVor,
	pruefwert,
	uebernimm,
	UebernahmeFehler
} from '../../../desktop/wiederherstellung.mjs';
import { schluesselPruefwert } from './schnappschuss';

/**
 * Übernahme eines wiederhergestellten Stands (desktop/wiederherstellung.mjs). Nach jedem Abbruch muss
 * genau ein vollständiger Bestand aktiv sein: der alte oder der neue, nie eine Mischung.
 */
const ALT = 'a'.repeat(64);
const NEU = 'b'.repeat(64);
const zu = (text: string) => Buffer.from(`zu:${text}`);
const auf = (daten: Buffer) => {
	const t = daten.toString();
	if (!t.startsWith('zu:')) throw new Error('unlesbar');
	return t.slice(3);
};
const info = {
	schluesselPruefwert: pruefwert(NEU),
	erstelltAm: '2026-12-01T10:00:00Z',
	dateien: 1,
	generation: 'g1'
};

function aufbau() {
	const v = mkdtempSync(join(tmpdir(), 'rs-ueb-'));
	const lege = (ordner: string, wer: string, schluessel: string | null) => {
		mkdirSync(join(ordner, 'dateien'), { recursive: true });
		writeFileSync(join(ordner, 'rechenschaft.db'), wer);
		writeFileSync(join(ordner, 'dateien', 'beleg'), wer);
		if (schluessel) writeFileSync(join(ordner, 'schluessel.bin'), zu(schluessel));
	};
	lege(v, 'alt', ALT);
	writeFileSync(join(v, 'rechenschaft.db-wal'), 'alt');
	lege(join(v, 'wiederherstellung-stand'), 'neu', null);
	return v;
}
const vormerken = (v: string) =>
	bereiteVor(v, { hex: NEU, info, verschluessele: zu, entschluessele: auf });

/** Welcher Bestand ist aktiv? Wirft bei einer Mischung */
function aktiv(v: string) {
	const teile = [
		readFileSync(join(v, 'rechenschaft.db'), 'utf8'),
		readFileSync(join(v, 'dateien', 'beleg'), 'utf8'),
		{ [ALT]: 'alt', [NEU]: 'neu' }[auf(readFileSync(join(v, 'schluessel.bin')))],
		existsSync(join(v, 'rechenschaft.db-wal')) ? 'alt' : 'neu'
	];
	expect(new Set(teile).size, teile.join(',')).toBe(1);
	return teile[0];
}
const altordner = (v: string) =>
	readdirSync(v).filter((n) => n.startsWith('vor-wiederherstellung'));

/** Dateizugriffe, die ab dem n-ten Aufruf scheitern: einmalig (Sperre) oder dauerhaft (Absturz) */
function stoerung(abAufruf: number, dauerhaft: boolean) {
	let n = 0;
	const pruefe = () => {
		n++;
		if (dauerhaft ? n >= abAufruf : n === abAufruf) throw new Error('gestört');
	};
	return {
		verschiebe: (a: string, b: string) => (pruefe(), renameSync(a, b)),
		schreibe: (p: string, t: string | Buffer) => {
			pruefe();
			writeFileSync(`${p}.neu`, t);
			renameSync(`${p}.neu`, p);
		},
		anzahl: () => n
	};
}

// Viele echte Dateioperationen: braucht unter Last mehr als die üblichen fünf Sekunden
describe('Übernahme eines wiederhergestellten Stands', { timeout: 60_000 }, () => {
	it('Prüfwert wie beim Sichern', () => {
		expect(pruefwert(NEU)).toBe(schluesselPruefwert(NEU));
	});

	it('tauscht Datenbank, Ablage und Schlüssel zusammen; der alte Bestand bleibt liegen', () => {
		const v = aufbau();
		expect(uebernimm(v, auf)).toBeNull();
		vormerken(v);
		expect(aktiv(v)).toBe('alt');
		expect(uebernimm(v, auf)).toEqual({ art: 'getauscht' });
		expect(aktiv(v)).toBe('neu');
		bestaetige(v);
		expect(existsSync(join(v, 'wiederherstellung.json'))).toBe(false);
		expect(existsSync(join(v, 'wiederherstellung-stand'))).toBe(false);
		expect(JSON.parse(readFileSync(join(v, 'wiederhergestellt.json'), 'utf8'))).toMatchObject({
			erstelltAm: info.erstelltAm,
			dateien: 1
		});
		const [alt] = altordner(v);
		expect(auf(readFileSync(join(v, alt, 'schluessel.bin')))).toBe(ALT);
		expect(readFileSync(join(v, alt, 'rechenschaft.db-wal'), 'utf8')).toBe('alt');
		expect(uebernimm(v, auf)).toBeNull();
		expect(aktiv(v)).toBe('neu');
	});

	it('falscher Schlüssel oder streikender Schlüsselbund: nichts wird vorgemerkt', () => {
		const v = aufbau();
		const mit = (teil: object) =>
			bereiteVor(v, { hex: NEU, info, verschluessele: zu, entschluessele: auf, ...teil });
		expect(() => mit({ hex: ALT })).toThrow(/gehört nicht/);
		expect(() =>
			mit({
				verschluessele: () => {
					throw new Error('kein Schlüsselbund');
				}
			})
		).toThrow(/kein Schlüsselbund/);
		expect(() => mit({ entschluessele: () => 'anderes' })).toThrow(/nicht richtig abgelegt/);
		expect(uebernimm(v, auf)).toBeNull();
		expect(aktiv(v)).toBe('alt');
	});

	it('Schlüssel nach dem Neustart unlesbar: alter Bestand unberührt, Grund wird gemerkt', () => {
		const v = aufbau();
		vormerken(v);
		const r = uebernimm(v, () => {
			throw new Error('gesperrt');
		});
		expect(r).toMatchObject({ art: 'abgelehnt', grund: expect.stringContaining('gesperrt') });
		expect(aktiv(v)).toBe('alt');
		expect(altordner(v)).toEqual([]);
		expect(readFileSync(join(v, 'wiederherstellung-fehler.json'), 'utf8')).toContain('gesperrt');
		// Auch der nächste Start übernimmt nichts mehr
		expect(uebernimm(v, auf)).toBeNull();
		expect(aktiv(v)).toBe('alt');
	});

	it('gesperrte Datei an jeder Stelle: danach gilt vollständig der alte oder der neue Bestand', () => {
		const probe = stoerung(Infinity, false);
		const p = aufbau();
		vormerken(p);
		uebernimm(p, auf, probe);
		expect(probe.anzahl()).toBeGreaterThan(7);
		for (let n = 1; n <= probe.anzahl(); n++) {
			const v = aufbau();
			vormerken(v);
			const r = uebernimm(v, auf, stoerung(n, false));
			expect(aktiv(v), `Schritt ${n}`).toBe(r?.art === 'getauscht' ? 'neu' : 'alt');
			expect(uebernimm(v, auf)).toBeNull();
			expect(aktiv(v)).toBe('alt');
		}
	});

	it('Absturz an jeder Stelle: der nächste Start bringt den neuen Bestand vollständig', () => {
		const probe = stoerung(Infinity, true);
		const p = aufbau();
		vormerken(p);
		uebernimm(p, auf, probe);
		for (let n = 1; n <= probe.anzahl(); n++) {
			const v = aufbau();
			vormerken(v);
			let ergebnis: string | undefined;
			try {
				ergebnis = uebernimm(v, auf, stoerung(n, true))?.art;
			} catch (e) {
				expect(e).toBeInstanceOf(UebernahmeFehler);
			}
			if (ergebnis === 'abgelehnt') expect(aktiv(v), `Schritt ${n}`).toBe('alt');
			else {
				expect(uebernimm(v, auf), `Schritt ${n}`).toEqual({ art: 'getauscht' });
				expect(aktiv(v)).toBe('neu');
			}
		}
	});

	it('neuer Stand öffnet sich nicht: Rückkehr beim nächsten Start, auch nach einem Absturz dabei', () => {
		for (let n = 1; n <= 12; n++) {
			const v = aufbau();
			vormerken(v);
			uebernimm(v, auf);
			// Der gescheiterte Start hat neben der neuen Datenbank schon eine -wal-Datei angelegt
			writeFileSync(join(v, 'rechenschaft.db-shm'), 'neu');
			expect(merkeRueckkehrVor(v, 'Datenbank beschädigt')).toBe(true);
			try {
				uebernimm(v, auf, stoerung(n, true));
			} catch (e) {
				expect(e).toBeInstanceOf(UebernahmeFehler);
			}
			uebernimm(v, auf);
			expect(aktiv(v), `Schritt ${n}`).toBe('alt');
			expect(existsSync(join(v, 'rechenschaft.db-shm'))).toBe(false);
			expect(existsSync(join(v, 'wiederherstellung.json'))).toBe(false);
		}
	});

	it('bricht der erste Start mit dem neuen Stand immer wieder ab, kommt der alte zurück', () => {
		const v = aufbau();
		vormerken(v);
		expect(uebernimm(v, auf)?.art).toBe('getauscht');
		expect(uebernimm(v, auf)?.art).toBe('getauscht');
		expect(uebernimm(v, auf)?.art).toBe('abgelehnt');
		expect(aktiv(v)).toBe('alt');
	});
});
