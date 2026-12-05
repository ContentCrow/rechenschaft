import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { kunden, rechnungen } from './db/schema';
import {
	alleGelesen,
	anzahlUngelesen,
	erzeuge,
	kalenderwoche,
	kandidaten,
	liste,
	markiereGelesen,
	speichereEinstellungen,
	stelleZu
} from './benachrichtigungen';
import type { SystemMeldung } from './systemMeldung';
import { speichereTodo } from './notizen';

async function aufbau() {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'X',
		inhaberVorname: '',
		inhaberNachname: '',
		email: 'x@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const k = db
		.insert(kunden)
		.values({ firmaId: 1, nummer: '10001', typ: 'privat', vorname: 'A', nachname: 'B' })
		.returning()
		.get();
	return { db, k };
}

it('Kalenderwoche nach ISO 8601', () => {
	expect(kalenderwoche('2026-11-02')).toBe('2026-W45');
	expect(kalenderwoche('2021-01-03')).toBe('2020-W53');
	expect(kalenderwoche('2024-12-30')).toBe('2025-W01');
});

it('To-dos: heute fällig / überfällig, Wiederholung und Abschalten', async () => {
	const { db, k } = await aufbau();
	speichereTodo(db, 1, null, {
		titel: 'Alt',
		beschreibung: '',
		faelligAm: '2026-10-30',
		kundeId: k.id
	});
	speichereTodo(db, 1, null, {
		titel: 'Heute',
		beschreibung: '',
		faelligAm: '2026-11-02',
		kundeId: null
	});
	speichereTodo(db, 1, null, {
		titel: 'Später',
		beschreibung: '',
		faelligAm: '2026-11-20',
		kundeId: null
	});
	const k1 = kandidaten(db, 1, '2026-11-02');
	expect(k1.map((b) => b.titel).sort()).toEqual([
		'To-do heute fällig: Heute',
		'To-do überfällig: Alt'
	]);
	expect(erzeuge(db, 1, k1)).toHaveLength(2);
	// einmal: am nächsten Tag nichts Neues zu „Alt“
	expect(erzeuge(db, 1, kandidaten(db, 1, '2026-11-03')).map((b) => b.titel)).toEqual([
		'To-do überfällig: Heute'
	]);
	speichereEinstellungen(db, 1, {
		aktiv: true,
		rechnungen: true,
		todos: true,
		wiederholung: 'taeglich'
	});
	expect(erzeuge(db, 1, kandidaten(db, 1, '2026-11-04'))).toHaveLength(2);
	expect(erzeuge(db, 1, kandidaten(db, 1, '2026-11-04'))).toHaveLength(0);
	speichereEinstellungen(db, 1, {
		aktiv: false,
		rechnungen: true,
		todos: true,
		wiederholung: 'taeglich'
	});
	expect(kandidaten(db, 1, '2026-11-05')).toEqual([]);
	// Lesen
	expect(anzahlUngelesen(db, 1)).toBe(5);
	const [erste] = liste(db, 1);
	expect(markiereGelesen(db, 1, erste.id)).toMatch(/^\/(todos|kunden)/);
	expect(anzahlUngelesen(db, 1)).toBe(4);
	expect(markiereGelesen(db, 1, 9999)).toBeNull();
	alleGelesen(db, 1);
	expect(anzahlUngelesen(db, 1)).toBe(0);
});

it('überfällige Rechnung', async () => {
	const { db, k } = await aufbau();
	db.insert(rechnungen)
		.values({
			firmaId: 1,
			nummer: '0001',
			typ: 'rechnung',
			status: 'offen',
			kundeId: k.id,
			rechnungsdatum: '2026-10-01',
			faelligAm: '2026-10-15'
		} as typeof rechnungen.$inferInsert)
		.run();
	const r = db.select().from(rechnungen).where(eq(rechnungen.nummer, '0001')).get();
	expect(r).toBeTruthy();
	const b = kandidaten(db, 1, '2026-11-02').filter((x) => x.art === 'rechnung_ueberfaellig');
	expect(b).toHaveLength(1);
	expect(b[0].titel).toBe('Rechnung 0001 überfällig');
	expect(b[0].url).toBe(`/rechnungen/${r!.id}`);
});

it('Zustellung als Systemmeldung, Klick führt über „gelesen“ zum Eintrag', async () => {
	const { db } = await aufbau();
	let b!: ReturnType<typeof erzeuge>[number];
	const g = globalThis as { __rechenschaftMelde?: (m: SystemMeldung) => boolean };
	const gezeigt: SystemMeldung[] = [];
	g.__rechenschaftMelde = (m) => (gezeigt.push(m), true);
	try {
		[b] = erzeuge(db, 1, [
			{ art: 'test', schluessel: 'test:1', titel: 'Test', text: 'Hallo', url: '/einstellungen' }
		]);
		const r = await stelleZu([b]);
		expect(r).toEqual({ gesendet: 1, fehler: [] });
		expect(gezeigt).toEqual([{ titel: 'Test', text: 'Hallo', url: `/benachrichtigungen/${b.id}` }]);
		// Betriebssystem zeigt nichts an (z. B. ausgeschaltet): nicht gezählt, aber kein Fehler
		g.__rechenschaftMelde = () => false;
		expect((await stelleZu([b])).gesendet).toBe(0);
	} finally {
		delete g.__rechenschaftMelde;
	}
	// Ohne Desktop-Hülle (Entwicklung im Browser): nur in der Glocke
	expect(await stelleZu([b])).toEqual({ gesendet: 0, fehler: [] });
});
