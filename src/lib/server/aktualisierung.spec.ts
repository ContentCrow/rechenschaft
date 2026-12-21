import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	istVorab,
	keinStabilesRelease,
	starteAktualisierung
} from '../../../desktop/aktualisierung.mjs';

/** Update-Suche der Desktop-Hülle mit nachgebildetem Updater: kein Netz, gestellte Uhr */
type Angebot = { version: string; macos12?: string } | Error | null;
type Meldung = { text: string };
const g = globalThis as { __rechenschaftMelde?: (m: Meldung) => boolean };
const gemeldet: string[] = [];

beforeEach(() => {
	vi.useFakeTimers();
	gemeldet.length = 0;
	g.__rechenschaftMelde = (m) => (gemeldet.push(m.text), true);
});
afterEach(() => {
	vi.useRealTimers();
	delete g.__rechenschaftMelde;
});

function aufbau(
	desktop: Record<string, unknown> = {},
	{ version = '0.2.0', angebot = null as Angebot, paket = '' } = {}
) {
	const ablage = { ...desktop };
	const griffe = new Map<string, (...a: unknown[]) => unknown>();
	const updater = Object.assign(new EventEmitter(), {
		channel: '',
		allowPrerelease: false,
		allowDowngrade: true,
		angebot,
		suchen: 0,
		async checkForUpdates() {
			updater.suchen++;
			updater.emit('checking-for-update');
			if (updater.angebot instanceof Error) {
				updater.emit('error', updater.angebot);
				throw updater.angebot;
			}
			if (updater.angebot) updater.emit('update-available', updater.angebot);
			else updater.emit('update-not-available');
		}
	});
	const starte = () =>
		starteAktualisierung({
			app: { isPackaged: true, getVersion: () => version },
			ipcMain: { handle: (k, f) => griffe.set(k, f) },
			autoUpdater: updater,
			lese: () => ablage,
			schreibe: (teil) => Object.assign(ablage, teil),
			vonEigenerSeite: () => true,
			paket
		});
	starte();
	const ruf = (k: string, ...a: unknown[]) => griffe.get(`aktualisierung:${k}`)!({}, ...a);
	type Status = { kanal: string; automatisch: boolean | null; zustand: { art: string } };
	return { updater, ablage, starte, ruf, status: () => ruf('status') as Status };
}
const STUNDE = 3_600_000;

describe('Update-Suche', () => {
	it('sucht nicht, solange niemand entschieden hat', async () => {
		const a = aufbau();
		await vi.advanceTimersByTimeAsync(13 * STUNDE);
		expect(a.updater.suchen).toBe(0);
		expect(a.status().automatisch).toBeNull();
		await a.ruf('suchen'); // bewusst ausgelöst
		expect(a.updater.suchen).toBe(1);
	});

	it('abgelehnt: nie von selbst; zugestimmt: sofort, dann alle sechs Stunden', async () => {
		const nein = aufbau();
		await nein.ruf('automatisch', false);
		await vi.advanceTimersByTimeAsync(13 * STUNDE);
		expect(nein.updater.suchen).toBe(0);

		const ja = aufbau();
		await ja.ruf('automatisch', true);
		expect(ja.updater.suchen).toBe(1);
		await vi.advanceTimersByTimeAsync(12.5 * STUNDE);
		expect(ja.updater.suchen).toBe(4); // sofort, nach einer Minute, nach 6 und 12 Stunden
	});

	it('meldet jede Version nur einmal, auch nach einem Neustart', async () => {
		const a = aufbau({ updatesPruefen: true }, { angebot: { version: '0.3.0' } });
		await vi.advanceTimersByTimeAsync(13 * STUNDE);
		a.starte();
		await a.ruf('suchen');
		expect(gemeldet).toHaveLength(1);
		a.updater.angebot = { version: '0.3.1' };
		await a.ruf('suchen');
		expect(gemeldet).toHaveLength(2);
	});

	it('stabiler Kanal nimmt keine Vorabversion an, auch wenn GitHub sie als regulär führt', async () => {
		const a = aufbau({}, { angebot: { version: '0.3.0-beta.1' } });
		await a.ruf('suchen');
		expect(a.status()).toMatchObject({ kanal: 'stabil', zustand: { art: 'keine-stabile' } });
		expect(gemeldet).toEqual([]);
		await a.ruf('kanal', 'beta');
		await a.ruf('suchen');
		expect(a.status().zustand.art).toBe('verfuegbar');
		await a.ruf('kanal', 'stabil');
		expect(a.status().zustand.art).toBe('bereit'); // altes Ergebnis gilt nicht mehr
	});

	it('wer eine Alpha testet, erfährt ohne weitere Einstellung von der nächsten', () => {
		const a = aufbau({}, { version: '0.1.0-alpha.1' });
		expect([a.status().kanal, a.updater.channel, a.updater.allowPrerelease]).toEqual([
			'beta',
			'alpha',
			true
		]);
		expect(a.updater.allowDowngrade).toBe(false);
		const b = aufbau({ updateKanal: 'beta' });
		expect(b.updater.channel).toBe('beta');
	});

	it('„noch kein stabiles Release“ ist kein Fehler, ein Netzausfall schon', async () => {
		const fehlt = new Error(
			'Cannot parse releases feed: Error: Unable to find latest version on GitHub (…), please ensure a production release exists: HttpError: 406'
		);
		const netz = new Error(
			'Cannot parse releases feed: Error: Unable to find latest version on GitHub (…), please ensure a production release exists: Error: net::ERR_INTERNET_DISCONNECTED'
		);
		expect([keinStabilesRelease(fehlt), keinStabilesRelease(netz)]).toEqual([true, false]);
		const a = aufbau({}, { angebot: fehlt });
		await a.ruf('suchen');
		expect(a.status().zustand.art).toBe('keine-stabile');
		a.updater.angebot = netz;
		await a.ruf('suchen');
		expect(a.status().zustand.art).toBe('fehler');
	});

	it('Paket für macOS 12: bietet nur Versionen an, die es dafür noch gibt', async () => {
		const mit = { version: '0.3.0', macos12: 'Rechenschaft-0.3.0-macos12-x64.dmg' };
		const a = aufbau({}, { paket: 'macos12', angebot: mit });
		await a.ruf('suchen');
		expect(a.status()).toMatchObject({ paket: 'macos12', zustand: { art: 'verfuegbar' } });

		a.updater.angebot = { version: '0.4.0' };
		await a.ruf('suchen');
		await a.ruf('suchen');
		expect(a.status().zustand).toMatchObject({ art: 'ohne-paket', version: '0.4.0' });
		expect(a.status().zustand).not.toHaveProperty('url');
		expect(gemeldet).toEqual([
			'Rechenschaft 0.3.0 kann heruntergeladen werden.',
			'Rechenschaft 0.4.0 braucht macOS 13 oder neuer.'
		]);

		// Alle anderen Pakete kennen die Angabe nicht
		const b = aufbau({}, { angebot: { version: '0.4.0' } });
		await b.ruf('suchen');
		expect(b.status().zustand.art).toBe('verfuegbar');
	});

	it('erkennt Vorabversionen nach SemVer', () => {
		expect(['0.1.0-alpha.1', '1.0.0-beta', '1.0.0', '1.0.0+b-7'].map(istVorab)).toEqual([
			true,
			true,
			false,
			false
		]);
	});
});
