/**
 * Zeiterfassung: Einträge je Kunde, Monatssummen und Stand des Zeitkontingents der gültigen
 * Vereinbarung (abgerechnete Zeit, sonst erfasste Zeit, im aktuellen Abrechnungszeitraum).
 */
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { kunden, todos, vereinbarungen, zeiten } from './db/schema';
import { kundenName } from '#lib/domain/kunde.js';
import { heuteIso, istIsoDatum, parseDatum } from '#lib/domain/datum.js';
import { parseDauer, zaehlendeMinuten } from '#lib/domain/zeit.js';
import { effektivesEnde, gueltigAm, periodeAm, type Rhythmus } from '#lib/domain/vereinbarung.js';

export function listeZeiten(
	db: DB,
	firmaId: number,
	opts: { kundeId?: number | null; von?: string; bis?: string } = {}
) {
	const b = [eq(zeiten.firmaId, firmaId)];
	if (opts.kundeId) b.push(eq(zeiten.kundeId, opts.kundeId));
	if (opts.von) b.push(gte(zeiten.datum, opts.von));
	if (opts.bis) b.push(lte(zeiten.datum, opts.bis));
	const liste = db
		.select()
		.from(zeiten)
		.where(and(...b))
		.orderBy(desc(zeiten.datum), desc(zeiten.id))
		.all();
	const ids = [...new Set(liste.map((z) => z.kundeId).filter((x): x is number => x !== null))];
	const namen = new Map(
		ids.length
			? db
					.select()
					.from(kunden)
					.where(inArray(kunden.id, ids))
					.all()
					.map((k) => [k.id, kundenName(k)])
			: []
	);
	return liste.map((z) => ({ ...z, kundeName: z.kundeId ? (namen.get(z.kundeId) ?? '') : '' }));
}

export function validiereZeit(e: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	const t = (k: string) => (e[k] ?? '').trim();
	let datum = '';
	try {
		datum = istIsoDatum(t('datum')) ? t('datum') : parseDatum(t('datum'));
	} catch {
		fehler.datum = 'Datum fehlt oder ist ungültig.';
	}
	let minuten: number | null = null;
	let abgerechnetMinuten: number | null = null;
	try {
		minuten = parseDauer(t('zeit'));
		if (!minuten || minuten <= 0) fehler.zeit = 'Zeit fehlt.';
	} catch (x) {
		fehler.zeit = (x as Error).message;
	}
	try {
		abgerechnetMinuten = parseDauer(t('abgerechnet'));
	} catch (x) {
		fehler.abgerechnet = (x as Error).message;
	}
	const k = Number(t('kundeId'));
	const td = Number(t('todoId'));
	return {
		werte: {
			datum,
			beschreibung: t('beschreibung'),
			minuten: minuten ?? 0,
			abgerechnetMinuten,
			kundeId: Number.isInteger(k) && k > 0 ? k : null,
			todoId: Number.isInteger(td) && td > 0 ? td : null
		},
		fehler,
		ok: !Object.keys(fehler).length
	};
}

export type ZeitWerte = ReturnType<typeof validiereZeit>['werte'];

export function speichereZeit(db: DB, firmaId: number, id: number | null, w: ZeitWerte) {
	if (
		w.kundeId &&
		!db
			.select()
			.from(kunden)
			.where(and(eq(kunden.firmaId, firmaId), eq(kunden.id, w.kundeId)))
			.get()
	)
		w = { ...w, kundeId: null };
	if (
		w.todoId &&
		!db
			.select()
			.from(todos)
			.where(and(eq(todos.firmaId, firmaId), eq(todos.id, w.todoId)))
			.get()
	)
		w = { ...w, todoId: null };
	if (id === null)
		return db
			.insert(zeiten)
			.values({ ...w, firmaId })
			.returning()
			.get();
	return db
		.update(zeiten)
		.set({ ...w, geaendertAm: new Date() })
		.where(and(eq(zeiten.firmaId, firmaId), eq(zeiten.id, id)))
		.returning()
		.get();
}

export function loescheZeit(db: DB, firmaId: number, id: number) {
	db.delete(zeiten)
		.where(and(eq(zeiten.firmaId, firmaId), eq(zeiten.id, id)))
		.run();
}

/** Zählende Minuten (abgerechnet, sonst erfasst) eines Kunden im Zeitraum. */
export function summeMinuten(db: DB, firmaId: number, kundeId: number, von: string, bis: string) {
	return (
		db
			.select({
				s: sql<number>`coalesce(sum(coalesce(${zeiten.abgerechnetMinuten}, ${zeiten.minuten})), 0)`
			})
			.from(zeiten)
			.where(
				and(
					eq(zeiten.firmaId, firmaId),
					eq(zeiten.kundeId, kundeId),
					gte(zeiten.datum, von),
					lte(zeiten.datum, bis)
				)
			)
			.get()?.s ?? 0
	);
}

export interface KontingentStand {
	kundeId: number;
	vereinbarungId: number;
	gewerblich: boolean;
	kontingent: number | null;
	verbraucht: number;
	rest: number | null;
	von: string;
	bis: string | null;
}

/** Stand je Kunde mit gültiger Vereinbarung am Stichtag (auch ohne Kontingent: verbrauchte Zeit). */
export function kontingentStaende(db: DB, firmaId: number, heute = heuteIso()) {
	const alle = db.select().from(vereinbarungen).where(eq(vereinbarungen.firmaId, firmaId)).all();
	const jeKunde = new Map<number, typeof alle>();
	for (const v of alle) jeKunde.set(v.kundeId, [...(jeKunde.get(v.kundeId) ?? []), v]);
	const staende = new Map<number, KontingentStand>();
	for (const [kundeId, liste] of jeKunde) {
		const v = gueltigAm(liste, heute);
		if (!v) continue;
		const p = periodeAm(v.gueltigAb, effektivesEnde(v, liste), v.rhythmus as Rhythmus, heute);
		if (!p) continue;
		const verbraucht = summeMinuten(db, firmaId, kundeId, p.von, p.bis ?? '9999-12-31');
		staende.set(kundeId, {
			kundeId,
			vereinbarungId: v.id,
			gewerblich: v.gewerblich,
			kontingent: v.kontingentMinuten,
			verbraucht,
			rest: v.kontingentMinuten === null ? null : v.kontingentMinuten - verbraucht,
			von: p.von,
			bis: p.bis
		});
	}
	return staende;
}

/** Monatssummen (zählende Minuten) je Kunde für ein Jahr. */
export function monatsUebersicht(db: DB, firmaId: number, jahr: number, kundeId?: number | null) {
	const liste = listeZeiten(db, firmaId, {
		kundeId,
		von: `${jahr}-01-01`,
		bis: `${jahr}-12-31`
	});
	const zeilen = new Map<
		string,
		{ kundeId: number | null; kundeName: string; monate: number[]; summe: number }
	>();
	for (const z of liste) {
		const key = String(z.kundeId ?? 0);
		const zeile = zeilen.get(key) ?? {
			kundeId: z.kundeId,
			kundeName: z.kundeName || 'ohne Kunde',
			monate: Array(12).fill(0),
			summe: 0
		};
		const m = Number(z.datum.slice(5, 7)) - 1;
		zeile.monate[m] += zaehlendeMinuten(z);
		zeile.summe += zaehlendeMinuten(z);
		zeilen.set(key, zeile);
	}
	return [...zeilen.values()].sort((a, b) => a.kundeName.localeCompare(b.kundeName, 'de'));
}
