/**
 * Benachrichtigungen: überfällige Rechnungen und überfällige bzw. heute fällige To-dos.
 * Sie erscheinen in der Glocke (Verlauf) und als Systembenachrichtigung der Desktop-Hülle
 * (siehe stelleZu).
 */
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { benachrichtigungEinstellungen, benachrichtigungen, firmen } from './db/schema';
import { listeRechnungen } from './rechnungen';
import { listeTodos } from './notizen';
import { systemMelder } from './systemMeldung';
import { heuteIso, formatDatum } from '#lib/domain/datum.js';
import { formatEuro } from '#lib/domain/geld.js';

export type Wiederholung = 'einmal' | 'taeglich' | 'woechentlich';
export const WIEDERHOLUNGEN: Record<Wiederholung, string> = {
	einmal: 'einmal je Eintrag',
	taeglich: 'täglich, solange überfällig',
	woechentlich: 'wöchentlich, solange überfällig'
};

// ------------------------------------------------------------------ Einstellungen

export function leseEinstellungen(db: DB, firmaId: number) {
	const e = db
		.select()
		.from(benachrichtigungEinstellungen)
		.where(eq(benachrichtigungEinstellungen.firmaId, firmaId))
		.get();
	return {
		aktiv: e?.aktiv ?? true,
		rechnungen: e?.rechnungen ?? true,
		todos: e?.todos ?? true,
		wiederholung: (e?.wiederholung ?? 'einmal') as Wiederholung
	};
}

export function speichereEinstellungen(
	db: DB,
	firmaId: number,
	w: { aktiv: boolean; rechnungen: boolean; todos: boolean; wiederholung: Wiederholung }
) {
	db.insert(benachrichtigungEinstellungen)
		.values({ firmaId, ...w })
		.onConflictDoUpdate({
			target: benachrichtigungEinstellungen.firmaId,
			set: { ...w, geaendertAm: new Date() }
		})
		.run();
}

// ------------------------------------------------------------------ Erzeugen

/** ISO-Kalenderwoche „2026-W45“ für die wöchentliche Wiederholung. */
export function kalenderwoche(iso: string) {
	const [y, m, t] = iso.split('-').map(Number);
	const d = new Date(Date.UTC(y, m - 1, t));
	// Donnerstag derselben Woche bestimmt das Jahr (ISO 8601)
	d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
	const jahresbeginn = Date.UTC(d.getUTCFullYear(), 0, 1);
	const woche = Math.ceil(((d.getTime() - jahresbeginn) / 86_400_000 + 1) / 7);
	return `${d.getUTCFullYear()}-W${String(woche).padStart(2, '0')}`;
}

const zeitraum = (w: Wiederholung, heute: string) =>
	w === 'einmal' ? '' : w === 'taeglich' ? `:${heute}` : `:${kalenderwoche(heute)}`;

export interface NeueBenachrichtigung {
	art: 'rechnung_ueberfaellig' | 'todo_ueberfaellig' | 'todo_faellig' | 'test' | 'sicherheit';
	schluessel: string;
	titel: string;
	text: string;
	url: string;
}

/** Was jetzt fällig wäre (ohne zu speichern) – getrennt für Tests. */
export function kandidaten(db: DB, firmaId: number, heute = heuteIso()): NeueBenachrichtigung[] {
	const e = leseEinstellungen(db, firmaId);
	if (!e.aktiv) return [];
	const z = zeitraum(e.wiederholung, heute);
	const liste: NeueBenachrichtigung[] = [];
	if (e.rechnungen)
		for (const r of listeRechnungen(db, firmaId))
			if (r.typ === 'rechnung' && r.status === 'offen' && r.ueberfaellig)
				liste.push({
					art: 'rechnung_ueberfaellig',
					schluessel: `rechnung:${r.id}${z}`,
					titel: `Rechnung ${r.nummer} überfällig`,
					text: `Die Zahlung von ${r.kundeName || 'unbekannt'} über ${formatEuro(r.offenCent)} ist seit ${formatDatum(r.faelligAm)} überfällig.`,
					url: `/rechnungen/${r.id}`
				});
	if (e.todos)
		for (const t of listeTodos(db, firmaId, { erledigteTage: 0 })) {
			if (t.status === 'erledigt' || !t.faelligAm || t.faelligAm > heute) continue;
			const ueber = t.faelligAm < heute;
			liste.push({
				art: ueber ? 'todo_ueberfaellig' : 'todo_faellig',
				// „heute fällig“ nur einmal; „überfällig“ folgt der Wiederholung
				schluessel: ueber ? `todo:${t.id}:ueber${z}` : `todo:${t.id}:heute:${heute}`,
				titel: ueber ? `To-do überfällig: ${t.titel}` : `To-do heute fällig: ${t.titel}`,
				text: [t.kundeName, ueber ? `fällig seit ${formatDatum(t.faelligAm)}` : '']
					.filter(Boolean)
					.join(' · '),
				url: t.kundeId ? `/kunden/${t.kundeId}?tab=todos` : '/todos'
			});
		}
	return liste;
}

/** Neue Benachrichtigungen speichern (Doppelte über den Schlüssel ausgeschlossen). */
export function erzeuge(db: DB, firmaId: number, liste: NeueBenachrichtigung[]) {
	const neu: (typeof benachrichtigungen.$inferSelect)[] = [];
	for (const b of liste) {
		const zeile = db
			.insert(benachrichtigungen)
			.values({ ...b, firmaId })
			.onConflictDoNothing()
			.returning()
			.get();
		if (zeile) neu.push(zeile);
	}
	return neu;
}

// ------------------------------------------------------------------ Lesen

export function liste(db: DB, firmaId: number, anzahl = 30) {
	return db
		.select()
		.from(benachrichtigungen)
		.where(eq(benachrichtigungen.firmaId, firmaId))
		.orderBy(desc(benachrichtigungen.erstelltAm), desc(benachrichtigungen.id))
		.limit(anzahl)
		.all();
}

export function anzahlUngelesen(db: DB, firmaId: number) {
	return (
		db
			.select({ n: sql<number>`count(*)` })
			.from(benachrichtigungen)
			.where(and(eq(benachrichtigungen.firmaId, firmaId), isNull(benachrichtigungen.gelesenAm)))
			.get()?.n ?? 0
	);
}

/** Als gelesen markieren; liefert das Ziel (oder null, wenn unbekannt). */
export function markiereGelesen(db: DB, firmaId: number, id: number) {
	const b = db
		.select()
		.from(benachrichtigungen)
		.where(and(eq(benachrichtigungen.firmaId, firmaId), eq(benachrichtigungen.id, id)))
		.get();
	if (!b) return null;
	if (!b.gelesenAm)
		db.update(benachrichtigungen)
			.set({ gelesenAm: new Date() })
			.where(eq(benachrichtigungen.id, id))
			.run();
	return b.url;
}

export function alleGelesen(db: DB, firmaId: number) {
	db.update(benachrichtigungen)
		.set({ gelesenAm: new Date() })
		.where(and(eq(benachrichtigungen.firmaId, firmaId), isNull(benachrichtigungen.gelesenAm)))
		.run();
}

// ------------------------------------------------------------------ Zustellung

/**
 * Neue Benachrichtigungen als Systemmeldung zustellen (ohne Push-Dienst; die Desktop-Hülle zeigt
 * sie über das Betriebssystem). Ein Klick markiert sie als gelesen. Ohne Hülle (Entwicklung im
 * Browser) stehen sie nur in der Glocke.
 */
export async function stelleZu(
	nachrichten: { id: number; titel: string; text: string; url: string }[]
): Promise<{ gesendet: number; fehler: string[] }> {
	const melde = systemMelder();
	if (!melde) return { gesendet: 0, fehler: [] };
	let gesendet = 0;
	const fehler: string[] = [];
	for (const n of nachrichten) {
		try {
			if (melde({ titel: n.titel, text: n.text, url: `/benachrichtigungen/${n.id}` })) gesendet++;
		} catch (e) {
			fehler.push((e as Error).message);
		}
	}
	return { gesendet, fehler };
}

/** Prüfen, speichern, zustellen – für Zeitplan und Seitenaufrufe. */
export async function pruefeUndSende(db: DB, firmaId: number) {
	const neu = erzeuge(db, firmaId, kandidaten(db, firmaId));
	if (neu.length) await stelleZu(neu);
	return neu.length;
}

const letztePruefung = new Map<number, number>();
/** Höchstens alle 5 Minuten je Firma (Seitenaufrufe lösen das aus, ohne zu warten). */
export function pruefeGedrosselt(db: DB, firmaId: number) {
	const jetzt = Date.now();
	if (jetzt - (letztePruefung.get(firmaId) ?? 0) < 5 * 60_000) return;
	letztePruefung.set(firmaId, jetzt);
	pruefeUndSende(db, firmaId).catch((e) => console.error('Benachrichtigungen:', e));
}

/** Zeitplan: alle 15 Minuten für alle Firmen (auch wenn niemand die App offen hat). */
export function starteBenachrichtigungen(db: DB) {
	const g = globalThis as { __rechenschaftBenachrichtigungen?: boolean };
	if (g.__rechenschaftBenachrichtigungen) return;
	g.__rechenschaftBenachrichtigungen = true;
	const lauf = () => {
		for (const f of db.select({ id: firmen.id }).from(firmen).all()) pruefeGedrosselt(db, f.id);
	};
	setTimeout(lauf, 10_000).unref?.();
	setInterval(lauf, 15 * 60_000).unref?.();
}
