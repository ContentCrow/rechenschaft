/**
 * Notizverlauf, Vereinbarungen und To-dos je Kunde.
 */
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { kunden, notizen, todos, vereinbarungen } from './db/schema';
import { erstelleEntwurf, istKleinunternehmerAm, speichereEntwurf } from './rechnungen';
import { kundenName } from '#lib/domain/kunde.js';
import { addiereTage, heuteIso, istIsoDatum, parseDatum } from '#lib/domain/datum.js';
import { formatBetrag } from '#lib/domain/geld.js';
import { istTodoFarbe } from '#lib/domain/todoFarben.js';
import { summeMinuten } from './zeiten';
import { parsePositionen } from '#lib/domain/rechnung.js';
import {
	abrechnungsPerioden,
	effektivesEnde,
	gueltigAm,
	RHYTHMEN,
	zeitraumText,
	type Rhythmus,
	type VereinbarungWerte
} from '#lib/domain/vereinbarung.js';

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];
const datum = (s: string) => (istIsoDatum(s) ? s : parseDatum(s));

function namenVon(db: DB, firmaId: number, ids: (number | null)[]) {
	const liste = [...new Set(ids.filter((x): x is number => x !== null))];
	if (!liste.length) return new Map<number, string>();
	return new Map(
		db
			.select()
			.from(kunden)
			.where(and(eq(kunden.firmaId, firmaId), inArray(kunden.id, liste)))
			.all()
			.map((k) => [k.id, kundenName(k)])
	);
}

// ------------------------------------------------------------------ Notizen

export function notizenZu(db: DB, firmaId: number, kundeId: number, neuesteZuerst = true) {
	return db
		.select()
		.from(notizen)
		.where(and(eq(notizen.firmaId, firmaId), eq(notizen.kundeId, kundeId)))
		.orderBy(
			neuesteZuerst ? desc(notizen.datum) : asc(notizen.datum),
			neuesteZuerst ? desc(notizen.id) : asc(notizen.id)
		)
		.all();
}

/** Notizen (eines Kunden oder aller) mit Kundenname und verknüpften To-dos. */
export function notizenListe(
	db: DB,
	firmaId: number,
	opts: { kundeId?: number | null; neuesteZuerst?: boolean } = {}
) {
	const neueste = opts.neuesteZuerst ?? true;
	const b = [eq(notizen.firmaId, firmaId)];
	if (opts.kundeId) b.push(eq(notizen.kundeId, opts.kundeId));
	const liste = db
		.select()
		.from(notizen)
		.where(and(...b))
		.orderBy(
			neueste ? desc(notizen.datum) : asc(notizen.datum),
			neueste ? desc(notizen.id) : asc(notizen.id)
		)
		.all();
	const ids = liste.map((n) => n.id);
	const verknuepft = ids.length
		? db
				.select()
				.from(todos)
				.where(and(eq(todos.firmaId, firmaId), inArray(todos.notizId, ids)))
				.orderBy(asc(todos.id))
				.all()
		: [];
	const namen = namenVon(
		db,
		firmaId,
		liste.map((n) => n.kundeId)
	);
	return liste.map((n) => ({
		...n,
		kundeName: n.kundeId ? (namen.get(n.kundeId) ?? '') : '',
		todos: verknuepft
			.filter((t) => t.notizId === n.id)
			.map((t) => ({ ...t, status: t.status as TodoStatus }))
	}));
}

export type NeuesTodo = { titel: string; faelligAm: string | null; farbe: string | null };

/** Neue To-dos aus dem Notizformular lesen (Felder todoTitel/todoFaellig/todoFarbe je Zeile). */
export function leseNotizTodos(f: FormData): { todos: NeuesTodo[]; fehler: string | null } {
	const titel = f.getAll('todoTitel').map(String);
	const faellig = f.getAll('todoFaellig').map(String);
	const farbe = f.getAll('todoFarbe').map(String);
	const ergebnis: NeuesTodo[] = [];
	for (let i = 0; i < titel.length; i++) {
		if (!titel[i].trim()) continue;
		const r = validiereTodo({ titel: titel[i], faelligAm: faellig[i], farbe: farbe[i] });
		if (!r.ok) return { todos: [], fehler: Object.values(r.fehler).join(' ') };
		ergebnis.push({ titel: r.werte.titel, faelligAm: r.werte.faelligAm, farbe: r.werte.farbe });
	}
	return { todos: ergebnis, fehler: null };
}

/**
 * Notiz speichern, neue To-dos dazu anlegen und – beim Bearbeiten – die Verknüpfung bestehender
 * To-dos desselben Kunden setzen (`verknuepft` = gewünschte Menge, undefined = unverändert).
 */
export function speichereNotizMitTodos(
	db: DB,
	firmaId: number,
	id: number | null,
	w: { kundeId: number; datum: string; text: string },
	neueTodos: NeuesTodo[],
	verknuepft?: number[]
) {
	return db.transaction((tx) => {
		const n = speichereNotiz(tx as unknown as DB, firmaId, id, w);
		if (!n) throw new Error('Notiz nicht gefunden');
		for (const t of neueTodos)
			speichereTodo(tx as unknown as DB, firmaId, null, {
				...t,
				beschreibung: '',
				kundeId: n.kundeId,
				notizId: n.id
			});
		if (verknuepft) {
			const kandidaten = tx
				.select({ id: todos.id, notizId: todos.notizId })
				.from(todos)
				.where(and(eq(todos.firmaId, firmaId), eq(todos.kundeId, n.kundeId!)))
				.all();
			const soll = new Set(verknuepft);
			for (const k of kandidaten) {
				if (soll.has(k.id) && k.notizId !== n.id)
					tx.update(todos).set({ notizId: n.id }).where(eq(todos.id, k.id)).run();
				else if (!soll.has(k.id) && k.notizId === n.id)
					tx.update(todos).set({ notizId: null }).where(eq(todos.id, k.id)).run();
			}
		}
		return n;
	});
}

export function validiereNotiz(e: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	let d = '';
	try {
		d = datum((e.datum ?? '').trim());
	} catch {
		fehler.datum = 'Datum fehlt oder ist ungültig.';
	}
	const text = (e.text ?? '').trim();
	if (!text) fehler.text = 'Text fehlt.';
	return { werte: { datum: d, text }, fehler, ok: !Object.keys(fehler).length };
}

export function speichereNotiz(
	db: DB,
	firmaId: number,
	id: number | null,
	w: { kundeId: number | null; datum: string; text: string }
) {
	if (id === null)
		return db
			.insert(notizen)
			.values({ ...w, firmaId })
			.returning()
			.get();
	return db
		.update(notizen)
		.set({ datum: w.datum, text: w.text, geaendertAm: new Date() })
		.where(and(eq(notizen.firmaId, firmaId), eq(notizen.id, id)))
		.returning()
		.get();
}

export function loescheNotiz(db: DB, firmaId: number, id: number) {
	db.delete(notizen)
		.where(and(eq(notizen.firmaId, firmaId), eq(notizen.id, id)))
		.run();
}

// ------------------------------------------------------------------ Vereinbarungen

export function vereinbarungenZu(db: DB, firmaId: number, kundeId: number, heute = heuteIso()) {
	const liste = db
		.select()
		.from(vereinbarungen)
		.where(and(eq(vereinbarungen.firmaId, firmaId), eq(vereinbarungen.kundeId, kundeId)))
		.orderBy(desc(vereinbarungen.gueltigAb), desc(vereinbarungen.id))
		.all();
	const namen = namenVon(
		db,
		firmaId,
		liste.map((v) => v.rechnungsempfaengerId)
	);
	const aktiv = gueltigAm(liste, heute);
	return liste.map((v) => ({
		...v,
		rhythmus: v.rhythmus as Rhythmus,
		endeEffektiv: effektivesEnde(v, liste),
		empfaengerName: v.rechnungsempfaengerId ? (namen.get(v.rechnungsempfaengerId) ?? '?') : null,
		aktiv: aktiv?.id === v.id,
		zukuenftig: v.gueltigAb > heute
	}));
}

export function speichereVereinbarung(
	db: DB,
	firmaId: number,
	kundeId: number,
	id: number | null,
	w: VereinbarungWerte
) {
	if (w.rechnungsempfaengerId === kundeId) w = { ...w, rechnungsempfaengerId: null };
	if (id === null)
		return db
			.insert(vereinbarungen)
			.values({ ...w, kundeId, firmaId })
			.returning()
			.get();
	return db
		.update(vereinbarungen)
		.set({ ...w, geaendertAm: new Date() })
		.where(and(eq(vereinbarungen.firmaId, firmaId), eq(vereinbarungen.id, id)))
		.returning()
		.get();
}

export function loescheVereinbarung(db: DB, firmaId: number, id: number) {
	db.delete(vereinbarungen)
		.where(and(eq(vereinbarungen.firmaId, firmaId), eq(vereinbarungen.id, id)))
		.run();
}

/** Für den Rechnungseditor: am Datum gültige Vereinbarungen, bei denen der Kunde Leistungs- oder Rechnungsempfänger ist. */
export function vereinbarungenFuerRechnung(db: DB, firmaId: number, kundeId: number, am: string) {
	const relevant = db
		.select()
		.from(vereinbarungen)
		.where(
			and(
				eq(vereinbarungen.firmaId, firmaId),
				or(eq(vereinbarungen.kundeId, kundeId), eq(vereinbarungen.rechnungsempfaengerId, kundeId))
			)
		)
		.all();
	const jeKunde = new Map<number, typeof relevant>();
	for (const v of relevant) jeKunde.set(v.kundeId, [...(jeKunde.get(v.kundeId) ?? []), v]);
	// Gültigkeit je Leistungsempfänger bestimmen (Ablösung nur innerhalb desselben Kunden)
	const gueltige = [...jeKunde.values()].flatMap((l) => {
		const alle = db
			.select()
			.from(vereinbarungen)
			.where(eq(vereinbarungen.kundeId, l[0].kundeId))
			.all();
		const g = gueltigAm(alle, am);
		return g && l.some((x) => x.id === g.id) ? [g] : [];
	});
	const namen = namenVon(
		db,
		firmaId,
		gueltige.flatMap((v) => [v.kundeId, v.rechnungsempfaengerId])
	);
	return gueltige.map((v) => ({
		...v,
		rhythmus: v.rhythmus as Rhythmus,
		kundeName: namen.get(v.kundeId) ?? '',
		empfaengerName: v.rechnungsempfaengerId ? (namen.get(v.rechnungsempfaengerId) ?? '') : null
	}));
}

// ------------------------------------------------------------------ To-dos

export type TodoStatus = 'offen' | 'in_arbeit' | 'erledigt';

export function listeTodos(
	db: DB,
	firmaId: number,
	/** erledigteTage: erledigte To-dos der letzten n Tage (Standard 30); `null` = alle. */
	opts: { kundeId?: number | null; erledigteTage?: number | null } = {}
) {
	const b = [eq(todos.firmaId, firmaId)];
	if (opts.kundeId) b.push(eq(todos.kundeId, opts.kundeId));
	const liste = db
		.select()
		.from(todos)
		.where(and(...b))
		.orderBy(asc(todos.sortierung), sql`coalesce(${todos.faelligAm}, '9999')`, asc(todos.id))
		.all();
	const grenze =
		opts.erledigteTage === null ? -Infinity : Date.now() - (opts.erledigteTage ?? 30) * 86_400_000;
	const namen = namenVon(
		db,
		firmaId,
		liste.map((t) => t.kundeId)
	);
	const notizIds = [...new Set(liste.map((t) => t.notizId).filter((x): x is number => x !== null))];
	const notizDaten = new Map(
		notizIds.length
			? db
					.select({ id: notizen.id, datum: notizen.datum })
					.from(notizen)
					.where(inArray(notizen.id, notizIds))
					.all()
					.map((n) => [n.id, n.datum])
			: []
	);
	const vIds = [
		...new Set(liste.map((t) => t.vereinbarungId).filter((x): x is number => x !== null))
	];
	const gewerblich = new Map(
		vIds.length
			? db
					.select({ id: vereinbarungen.id, g: vereinbarungen.gewerblich })
					.from(vereinbarungen)
					.where(inArray(vereinbarungen.id, vIds))
					.all()
					.map((v) => [v.id, v.g])
			: []
	);
	return liste
		.filter((t) => t.status !== 'erledigt' || (t.erledigtAm?.getTime() ?? 0) >= grenze)
		.map((t) => ({
			...t,
			status: t.status as TodoStatus,
			kundeName: t.kundeId ? (namen.get(t.kundeId) ?? '') : '',
			notizDatum: t.notizId ? (notizDaten.get(t.notizId) ?? null) : null,
			/** false bei Abrechnungs-To-dos aus nicht gewerblichen Vereinbarungen (keine Rechnung). */
			gewerblich: t.vereinbarungId ? (gewerblich.get(t.vereinbarungId) ?? true) : true
		}));
}

export function faelligeTodos(db: DB, firmaId: number, heute = heuteIso()) {
	return listeTodos(db, firmaId, { erledigteTage: 0 }).filter(
		(t) => t.status !== 'erledigt' && t.faelligAm !== null && t.faelligAm <= addiereTage(heute, 7)
	);
}

export function validiereTodo(e: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	const titel = (e.titel ?? '').trim();
	if (!titel) fehler.titel = 'Titel fehlt.';
	let faelligAm: string | null = null;
	if ((e.faelligAm ?? '').trim())
		try {
			faelligAm = datum(e.faelligAm!.trim());
		} catch {
			fehler.faelligAm = 'Datum ist ungültig.';
		}
	const k = Number(e.kundeId);
	const farbe = (e.farbe ?? '').trim();
	if (farbe && !istTodoFarbe(farbe)) fehler.farbe = 'Unbekannte Farbe.';
	return {
		werte: {
			titel,
			beschreibung: (e.beschreibung ?? '').trim(),
			faelligAm,
			kundeId: Number.isInteger(k) && k > 0 ? k : null,
			farbe: istTodoFarbe(farbe) ? farbe : null
		},
		fehler,
		ok: !Object.keys(fehler).length
	};
}

export function speichereTodo(
	db: DB,
	firmaId: number,
	id: number | null,
	w: {
		titel: string;
		beschreibung: string;
		faelligAm: string | null;
		kundeId: number | null;
		farbe?: string | null;
		notizId?: number | null;
	}
) {
	if (id === null) {
		const min =
			db
				.select({ s: sql<number>`coalesce(min(${todos.sortierung}), 0)` })
				.from(todos)
				.where(and(eq(todos.firmaId, firmaId), eq(todos.status, 'offen')))
				.get()?.s ?? 0;
		return db
			.insert(todos)
			.values({ ...w, firmaId, sortierung: min - 1 })
			.returning()
			.get();
	}
	return db
		.update(todos)
		.set({ ...w, geaendertAm: new Date() })
		.where(and(eq(todos.firmaId, firmaId), eq(todos.id, id)))
		.returning()
		.get();
}

/** Status ändern und in der Zielspalte an Position `index` einsortieren (Kanban). */
export function verschiebeTodo(
	db: DB,
	firmaId: number,
	id: number,
	status: TodoStatus,
	index?: number
) {
	db.transaction((tx) => {
		const t = tx
			.select()
			.from(todos)
			.where(and(eq(todos.firmaId, firmaId), eq(todos.id, id)))
			.get();
		if (!t) throw new Error('To-do nicht gefunden');
		const spalte = tx
			.select({ id: todos.id })
			.from(todos)
			.where(and(eq(todos.firmaId, firmaId), eq(todos.status, status)))
			.orderBy(asc(todos.sortierung), asc(todos.id))
			.all()
			.map((x) => x.id)
			.filter((x) => x !== id);
		spalte.splice(index === undefined ? 0 : Math.max(0, Math.min(index, spalte.length)), 0, id);
		spalte.forEach((x, i) => tx.update(todos).set({ sortierung: i }).where(eq(todos.id, x)).run());
		tx.update(todos)
			.set({
				status,
				erledigtAm: status === 'erledigt' ? (t.erledigtAm ?? new Date()) : null,
				geaendertAm: new Date()
			})
			.where(eq(todos.id, id))
			.run();
	});
}

export function loescheTodo(db: DB, firmaId: number, id: number) {
	db.delete(todos)
		.where(and(eq(todos.firmaId, firmaId), eq(todos.id, id)))
		.run();
}

/**
 * Abrechnungs-To-dos aus Vereinbarungen erzeugen: für jede Periode, die in den nächsten
 * `vorlaufTage` Tagen endet. Keine Altlasten: nur Perioden, die nach dem Anlegen der
 * Vereinbarung enden, und jede Periode nur einmal (auch wenn das To-do gelöscht wurde).
 */
export function erzeugeAbrechnungsTodos(
	db: DB,
	firmaId: number,
	heute = heuteIso(),
	vorlaufTage = 7
) {
	const alle = db.select().from(vereinbarungen).where(eq(vereinbarungen.firmaId, firmaId)).all();
	let neu = 0;
	db.transaction((tx: Tx) => {
		for (const v of alle) {
			if (!RHYTHMEN[v.rhythmus as Rhythmus].monate) continue;
			const desKunden = alle.filter((x) => x.kundeId === v.kundeId);
			const angelegt = v.erstelltAm.toISOString().slice(0, 10);
			const perioden = abrechnungsPerioden(
				v.gueltigAb,
				effektivesEnde(v, desKunden),
				v.rhythmus as Rhythmus,
				addiereTage(heute, vorlaufTage)
			).filter((p) => p.bis >= angelegt && (!v.todosErzeugtBis || p.bis > v.todosErzeugtBis));
			if (!perioden.length) continue;
			const namen = namenVon(db, firmaId, [v.kundeId, v.rechnungsempfaengerId]);
			for (const p of perioden) {
				const an = v.rechnungsempfaengerId
					? ` – Rechnung an ${namen.get(v.rechnungsempfaengerId)}`
					: '';
				tx.insert(todos)
					.values({
						firmaId,
						kundeId: v.kundeId,
						titel: `${v.gewerblich ? 'Rechnung stellen' : 'Stunden abrechnen'}: ${namen.get(v.kundeId)} (${zeitraumText(p.von, p.bis)})`,
						beschreibung: [
							v.stundensatzCent !== null ? `Stundensatz ${formatBetrag(v.stundensatzCent)} €` : '',
							v.umfang ? `Umfang: ${v.umfang}` : '',
							v.gewerblich ? an.slice(3) : 'nicht gewerblich – keine Rechnung'
						]
							.filter(Boolean)
							.join(' · '),
						faelligAm: p.bis,
						vereinbarungId: v.id,
						periodeVon: p.von,
						periodeBis: p.bis,
						quelle: 'abrechnung'
					})
					.onConflictDoNothing()
					.run();
				neu++;
			}
			tx.update(vereinbarungen)
				.set({ todosErzeugtBis: perioden.at(-1)!.bis })
				.where(eq(vereinbarungen.id, v.id))
				.run();
		}
	});
	return neu;
}

/** Rechnungsentwurf aus einem Abrechnungs-To-do: Empfänger, Zeitraum und Stundensatz vorbelegt. */
export function rechnungAusTodo(db: DB, firmaId: number, nutzerId: number, todoId: number) {
	const t = db
		.select()
		.from(todos)
		.where(and(eq(todos.firmaId, firmaId), eq(todos.id, todoId)))
		.get();
	if (!t) throw new Error('To-do nicht gefunden');
	if (t.rechnungId) return t.rechnungId;
	const v = t.vereinbarungId
		? db.select().from(vereinbarungen).where(eq(vereinbarungen.id, t.vereinbarungId)).get()
		: undefined;
	if (v && !v.gewerblich)
		throw new Error('Die Vereinbarung ist nicht gewerblich – dafür wird keine Rechnung erstellt.');
	const empfaengerId = v?.rechnungsempfaengerId ?? t.kundeId;
	// Menge aus der Zeiterfassung (abgerechnete Zeit im Zeitraum), sonst 1
	const minuten =
		v && t.periodeVon && t.periodeBis
			? summeMinuten(db, firmaId, v.kundeId, t.periodeVon, t.periodeBis)
			: 0;
	const r = erstelleEntwurf(db, firmaId, nutzerId, empfaengerId);
	if (v && t.periodeVon && t.periodeBis) {
		const kunde = db.select().from(kunden).where(eq(kunden.id, v.kundeId)).get()!;
		const zeitraum = zeitraumText(t.periodeVon, t.periodeBis);
		const { positionen } = parsePositionen(
			[
				{
					artikelId: null,
					artikelnummer: '',
					bezeichnung: v.rechnungsempfaengerId
						? `Leistungen für ${kundenName(kunde)} (${zeitraum})`
						: `Leistungen ${zeitraum}`,
					beschreibung: v.umfang,
					menge: minuten ? String(Math.round((minuten / 60) * 100) / 100).replace('.', ',') : '1',
					einheitName: v.stundensatzCent !== null ? 'Std.' : '',
					einheitCode: v.stundensatzCent !== null ? 'HUR' : 'C62',
					preis: v.stundensatzCent !== null ? formatBetrag(v.stundensatzCent) : '0',
					rabatt: ''
				}
			],
			istKleinunternehmerAm(db, firmaId, r.rechnungsdatum)
		);
		speichereEntwurf(db, firmaId, r.id, {
			kundeId: empfaengerId,
			rechnungsdatum: r.rechnungsdatum,
			leistungVon: t.periodeVon,
			leistungBis: t.periodeBis,
			zahlungsbedingungId: r.zahlungsbedingungId,
			titel: r.titel,
			einleitung: r.einleitung,
			schlusstext: r.schlusstext,
			positionen
		});
	}
	db.update(todos)
		.set({
			rechnungId: r.id,
			status: t.status === 'offen' ? 'in_arbeit' : t.status,
			geaendertAm: new Date()
		})
		.where(eq(todos.id, t.id))
		.run();
	return r.id;
}

/** Alle am Datum gültigen Vereinbarungen (für Hinweise im Rechnungseditor, Kunde wählbar). */
export function aktiveVereinbarungen(db: DB, firmaId: number, am: string) {
	const alle = db.select().from(vereinbarungen).where(eq(vereinbarungen.firmaId, firmaId)).all();
	const jeKunde = new Map<number, typeof alle>();
	for (const v of alle) jeKunde.set(v.kundeId, [...(jeKunde.get(v.kundeId) ?? []), v]);
	const gueltige = [...jeKunde.values()].map((l) => gueltigAm(l, am)).filter((v) => v !== null);
	const namen = namenVon(
		db,
		firmaId,
		gueltige.flatMap((v) => [v.kundeId, v.rechnungsempfaengerId])
	);
	return gueltige.map((v) => ({
		id: v.id,
		kundeId: v.kundeId,
		rechnungsempfaengerId: v.rechnungsempfaengerId,
		kundeName: namen.get(v.kundeId) ?? '',
		empfaengerName: v.rechnungsempfaengerId ? (namen.get(v.rechnungsempfaengerId) ?? '') : null,
		stundensatzCent: v.stundensatzCent,
		rhythmusTitel: RHYTHMEN[v.rhythmus as Rhythmus].titel,
		umfang: v.umfang,
		gueltigAb: v.gueltigAb,
		gewerblich: v.gewerblich,
		kontingentMinuten: v.kontingentMinuten
	}));
}
