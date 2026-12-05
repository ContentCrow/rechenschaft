import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { firmen, kunden, nutzer, positionen, rechnungen, todos, vereinbarungen } from './db/schema';
import {
	erzeugeAbrechnungsTodos,
	listeTodos,
	loescheNotiz,
	loescheTodo,
	notizenListe,
	notizenZu,
	rechnungAusTodo,
	speichereNotiz,
	speichereNotizMitTodos,
	speichereTodo,
	speichereVereinbarung,
	validiereTodo,
	vereinbarungenFuerRechnung,
	vereinbarungenZu,
	verschiebeTodo
} from './notizen';
import { loescheKunde } from './kunden';
import { kontingentStaende, speichereZeit, validiereZeit } from './zeiten';
import { validiereVereinbarung } from '#lib/domain/vereinbarung.js';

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
	db.update(firmen).set({ strasse: 'Weg 1', plz: '44793', ort: 'Bochum' }).run();
	const neu = (nummer: string, nachname: string) =>
		db
			.insert(kunden)
			.values({
				firmaId: 1,
				nummer,
				typ: 'privat',
				vorname: 'A',
				nachname,
				strasse: 'S 1',
				plz: '12345',
				ort: 'O'
			})
			.returning()
			.get();
	return {
		db,
		nutzerId: db.select().from(nutzer).get()!.id,
		kunde: neu('10001', 'Kunde'),
		kollegin: neu('10002', 'Kollegin')
	};
}

it('Notizverlauf nach Datum sortierbar', async () => {
	const { db, kunde } = await aufbau();
	speichereNotiz(db, 1, null, { kundeId: kunde.id, datum: '2025-03-01', text: 'Stundensatz 60 €' });
	speichereNotiz(db, 1, null, { kundeId: kunde.id, datum: '2026-01-15', text: 'ab Februar 70 €' });
	speichereNotiz(db, 1, null, {
		kundeId: kunde.id,
		datum: '2025-09-01',
		text: 'quartalsweise abrechnen'
	});
	expect(notizenZu(db, 1, kunde.id).map((n) => n.datum)).toEqual([
		'2026-01-15',
		'2025-09-01',
		'2025-03-01'
	]);
	expect(notizenZu(db, 1, kunde.id, false).map((n) => n.datum)).toEqual([
		'2025-03-01',
		'2025-09-01',
		'2026-01-15'
	]);
});

it('Vereinbarungen: Ablösung, Abrechnungs-To-dos ohne Doppelte, Rechnung an Kollegin', async () => {
	const { db, nutzerId, kunde, kollegin } = await aufbau();
	const v1 = validiereVereinbarung({
		gueltigAb: '2025-01-01',
		stundensatz: '60',
		rhythmus: 'quartalsweise'
	}).werte;
	const v2 = validiereVereinbarung({
		gueltigAb: '2026-02-01',
		stundensatz: '70,00',
		rhythmus: 'monatlich',
		rechnungsempfaengerId: String(kollegin.id),
		umfang: 'max. 10 Std./Monat'
	}).werte;
	speichereVereinbarung(db, 1, kunde.id, null, v1);
	const b = speichereVereinbarung(db, 1, kunde.id, null, v2);
	// Angelegt am 02.11.2026 (fest, damit der Test nicht vom Tagesdatum abhängt)
	db.update(vereinbarungen)
		.set({ erstelltAm: new Date('2026-11-02T10:00:00Z') })
		.run();

	const liste = vereinbarungenZu(db, 1, kunde.id, '2026-11-20');
	expect(liste.find((x) => x.id === b.id)).toMatchObject({
		aktiv: true,
		empfaengerName: 'A Kollegin'
	});
	expect(liste.find((x) => x.id !== b.id)).toMatchObject({
		aktiv: false,
		endeEffektiv: '2026-01-31'
	});

	// Keine Altlasten aus 2025/2026 – nur die Periode, die nach dem Anlegen endet (Nov 2026)
	expect(erzeugeAbrechnungsTodos(db, 1, '2026-11-25')).toBe(1);
	expect(erzeugeAbrechnungsTodos(db, 1, '2026-11-26')).toBe(0);
	const t = listeTodos(db, 1);
	expect(t).toHaveLength(1);
	expect(t[0]).toMatchObject({
		titel: 'Rechnung stellen: A Kunde (11/2026)',
		faelligAm: '2026-11-30',
		periodeVon: '2026-11-01'
	});
	expect(t[0].beschreibung).toMatch(
		/70,00 €.*Umfang: max\. 10 Std\.\/Monat.*Rechnung an A Kollegin/
	);

	// Kollegin ist Rechnungsempfängerin → nicht löschbar
	expect(() => loescheKunde(db, 1, kollegin.id)).toThrow(/Rechnungsempfänger/);

	// Rechnung aus dem To-do: an die Kollegin, Zeitraum und Stundensatz vorbelegt
	const rid = rechnungAusTodo(db, 1, nutzerId, t[0].id);
	const r = db.select().from(rechnungen).where(eq(rechnungen.id, rid)).get()!;
	expect(r).toMatchObject({
		kundeId: kollegin.id,
		leistungVon: '2026-11-01',
		leistungBis: '2026-11-30',
		status: 'entwurf'
	});
	expect(db.select().from(positionen).where(eq(positionen.rechnungId, rid)).get()).toMatchObject({
		bezeichnung: 'Leistungen für A Kunde (11/2026)',
		einzelpreisCent: 7000,
		einheitName: 'Std.'
	});
	expect(listeTodos(db, 1)[0]).toMatchObject({ status: 'in_arbeit', rechnungId: rid });
	expect(rechnungAusTodo(db, 1, nutzerId, t[0].id)).toBe(rid);

	// Hinweis im Editor: auch beim Rechnungsempfänger sichtbar
	expect(
		vereinbarungenFuerRechnung(db, 1, kollegin.id, '2026-11-30').map((v) => v.kundeName)
	).toEqual(['A Kunde']);

	// Gelöschtes Abrechnungs-To-do wird nicht neu erzeugt; nächster Monat schon
	loescheTodo(db, 1, t[0].id);
	expect(erzeugeAbrechnungsTodos(db, 1, '2026-11-27')).toBe(0);
	expect(erzeugeAbrechnungsTodos(db, 1, '2026-12-24')).toBe(1);
});

it('Kanban: verschieben und sortieren', async () => {
	const { db } = await aufbau();
	const neu = (titel: string) =>
		db.insert(todos).values({ firmaId: 1, titel }).returning().get().id;
	const [a, b, c] = [neu('A'), neu('B'), neu('C')];
	verschiebeTodo(db, 1, c, 'offen', 0);
	expect(listeTodos(db, 1).map((t) => t.titel)).toEqual(['C', 'A', 'B']);
	verschiebeTodo(db, 1, a, 'erledigt');
	const t = listeTodos(db, 1);
	expect(t.find((x) => x.id === a)).toMatchObject({ status: 'erledigt' });
	expect(t.find((x) => x.id === a)!.erledigtAm).toBeInstanceOf(Date);
	verschiebeTodo(db, 1, a, 'offen', 1);
	expect(
		listeTodos(db, 1)
			.filter((x) => x.status === 'offen')
			.map((x) => x.titel)
	).toEqual(['C', 'A', 'B']);
	void b;
});

it('Notiz mit To-dos anlegen, Verknüpfung ändern, Löschen lässt To-dos stehen', async () => {
	const { db, kunde, kollegin } = await aufbau();
	const n = speichereNotizMitTodos(
		db,
		1,
		null,
		{ kundeId: kunde.id, datum: '2026-11-02', text: 'Telefonat' },
		[
			{ titel: 'Angebot schicken', faelligAm: '2026-11-05', farbe: 'rot' },
			{ titel: 'Rückruf', faelligAm: null, farbe: null }
		]
	);
	const fremd = speichereTodo(db, 1, null, {
		titel: 'Anderer Kunde',
		beschreibung: '',
		faelligAm: null,
		kundeId: kollegin.id
	});
	const eigen = speichereTodo(db, 1, null, {
		titel: 'Schon da',
		beschreibung: '',
		faelligAm: null,
		kundeId: kunde.id
	});
	let liste = notizenListe(db, 1, { kundeId: kunde.id });
	expect(liste[0].todos.map((t) => [t.titel, t.farbe, t.kundeId])).toEqual([
		['Angebot schicken', 'rot', kunde.id],
		['Rückruf', null, kunde.id]
	]);
	// Verknüpfung: „Rückruf“ lösen, bestehendes To-do anhängen; fremder Kunde wird ignoriert
	const [angebot] = liste[0].todos;
	speichereNotizMitTodos(
		db,
		1,
		n.id,
		{ kundeId: kunde.id, datum: '2026-11-02', text: 'Telefonat (ergänzt)' },
		[],
		[angebot.id, eigen.id, fremd.id]
	);
	liste = notizenListe(db, 1, { kundeId: kunde.id });
	expect(liste[0].todos.map((t) => t.titel)).toEqual(['Angebot schicken', 'Schon da']);
	expect(liste[0].text).toBe('Telefonat (ergänzt)');
	expect(listeTodos(db, 1).find((t) => t.id === eigen.id)?.notizDatum).toBe('2026-11-02');
	loescheNotiz(db, 1, n.id);
	expect(
		listeTodos(db, 1)
			.filter((t) => t.kundeId === kunde.id)
			.map((t) => [t.titel, t.notizId])
	).toEqual(
		expect.arrayContaining([
			['Angebot schicken', null],
			['Schon da', null]
		])
	);
});

it('To-do-Farbe wird geprüft; erledigteTage null zeigt alle Erledigten', async () => {
	const { db } = await aufbau();
	expect(validiereTodo({ titel: 'x', farbe: 'pink' }).ok).toBe(false);
	expect(validiereTodo({ titel: 'x', farbe: 'gruen' }).werte.farbe).toBe('gruen');
	expect(validiereTodo({ titel: 'x', farbe: '' }).werte.farbe).toBeNull();
	const t = speichereTodo(db, 1, null, {
		titel: 'alt',
		beschreibung: '',
		faelligAm: null,
		kundeId: null
	});
	verschiebeTodo(db, 1, t.id, 'erledigt');
	db.update(todos)
		.set({ erledigtAm: new Date(Date.now() - 90 * 86_400_000) })
		.where(eq(todos.id, t.id))
		.run();
	expect(listeTodos(db, 1).length).toBe(0);
	expect(listeTodos(db, 1, { erledigteTage: null }).length).toBe(1);
	expect(() => verschiebeTodo(db, 1, 999, 'offen')).toThrow();
});

it('Zeitkontingent, Rechnungsmenge aus Zeiten, nicht gewerbliche Vereinbarung', async () => {
	const { db, kunde, kollegin, nutzerId } = await aufbau();
	const v = speichereVereinbarung(db, 1, kunde.id, null, {
		...validiereVereinbarung({
			gueltigAb: '2026-10-01',
			stundensatz: '70',
			rhythmus: 'monatlich',
			kontingent: '10:00'
		}).werte
	});
	db.update(vereinbarungen)
		.set({ erstelltAm: new Date('2026-10-01T00:00:00Z') })
		.where(eq(vereinbarungen.id, v.id))
		.run();
	const zeit = (datum: string, zeit: string, abgerechnet = '') =>
		speichereZeit(
			db,
			1,
			null,
			validiereZeit({ datum, zeit, abgerechnet, kundeId: String(kunde.id) }).werte
		);
	zeit('2026-10-01', '2:15', '2:00');
	zeit('2026-10-20', '0:30');
	zeit('2026-11-02', '1:00');
	const okt = kontingentStaende(db, 1, '2026-10-25').get(kunde.id)!;
	expect([okt.von, okt.bis, okt.verbraucht, okt.rest]).toEqual([
		'2026-10-01',
		'2026-10-31',
		150,
		450
	]);
	expect(kontingentStaende(db, 1, '2026-11-05').get(kunde.id)!.verbraucht).toBe(60);
	// Rechnung aus dem Oktober-To-do: Menge = 2,5 Std.
	erzeugeAbrechnungsTodos(db, 1, '2026-10-31', 0);
	const t = listeTodos(db, 1, { kundeId: kunde.id })[0];
	expect(t.titel).toMatch(/^Rechnung stellen/);
	const rid = rechnungAusTodo(db, 1, nutzerId, t.id);
	const pos = db.select().from(positionen).where(eq(positionen.rechnungId, rid)).all();
	expect(pos[0].mengeZehntausendstel).toBe(25_000); // 2:30 Std. = 2,5
	// nicht gewerblich: anderes To-do, keine Rechnung
	const mini = speichereVereinbarung(db, 1, kollegin.id, null, {
		...validiereVereinbarung({
			gueltigAb: '2026-10-01',
			rhythmus: 'monatlich',
			nichtGewerblich: 'on'
		}).werte
	});
	expect(mini.gewerblich).toBe(false);
	db.update(vereinbarungen)
		.set({ erstelltAm: new Date('2026-10-01T00:00:00Z') })
		.where(eq(vereinbarungen.id, mini.id))
		.run();
	erzeugeAbrechnungsTodos(db, 1, '2026-10-31', 0);
	const mt = listeTodos(db, 1, { kundeId: kollegin.id })[0];
	expect(mt.titel).toMatch(/^Stunden abrechnen/);
	expect(mt.gewerblich).toBe(false);
	expect(() => rechnungAusTodo(db, 1, nutzerId, mt.id)).toThrow(/nicht gewerblich/);
});
