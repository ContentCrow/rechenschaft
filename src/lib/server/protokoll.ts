import { and, desc, gte, lte } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { fehlerprotokoll } from './db/schema';

/**
 * Fehlerprotokoll: unerwartete Fehler aus Server, Oberfläche, Hauptprozess und Updater landen in
 * der Tabelle `fehlerprotokoll` – also in der verschlüsselten Datenbank, nicht als Klartext-Datei.
 * Nach außen geht es nur über „Fehler melden“ (rueckmeldung.ts), vorher anonymisiert.
 *
 * In Meldungen gehören keine Geschäftsdaten: nur Fehlertext und Stack, als Pfad nur der
 * URL-Pfad (ohne Suchparameter – darin können Suchbegriffe stehen).
 */
export type Quelle = 'server' | 'oberflaeche' | 'hauptprozess' | 'aktualisierung';
export const QUELLEN: Quelle[] = ['server', 'oberflaeche', 'hauptprozess', 'aktualisierung'];
export type Eintrag = { quelle: Quelle; pfad?: string; status?: number; meldung: string };

const MAX_MELDUNG = 4000;
/** Ältere Einträge fallen weg – das Protokoll wächst nicht unbegrenzt. */
export const MAX_EINTRAEGE = 500;

export function protokolliere(db: DB, e: Eintrag) {
	try {
		db.insert(fehlerprotokoll)
			.values({
				quelle: QUELLEN.includes(e.quelle) ? e.quelle : 'server',
				pfad: String(e.pfad ?? '').slice(0, 300),
				status: Number.isInteger(e.status) ? Number(e.status) : 0,
				meldung: String(e.meldung).slice(0, MAX_MELDUNG)
			})
			.run();
		const grenze = db
			.select({ id: fehlerprotokoll.id })
			.from(fehlerprotokoll)
			.orderBy(desc(fehlerprotokoll.id))
			.limit(1)
			.offset(MAX_EINTRAEGE)
			.get();
		if (grenze) db.delete(fehlerprotokoll).where(lte(fehlerprotokoll.id, grenze.id)).run();
	} catch (fehler) {
		// Das Protokoll darf nie selbst einen Fehler auslösen
		console.error('Fehlerprotokoll nicht schreibbar:', fehler);
	}
}

/** Fehler (auch mit cause) als Text: Stack, sonst Name und Meldung */
export function fehlertext(fehler: unknown, tiefe = 0): string {
	if (!(fehler instanceof Error)) return String(fehler);
	let text = fehler.stack ?? `${fehler.name}: ${fehler.message}`;
	if (fehler.cause !== undefined && tiefe < 3)
		text += `\nUrsache: ${fehlertext(fehler.cause, tiefe + 1)}`;
	return text;
}

export type Zeile = typeof fehlerprotokoll.$inferSelect;

/**
 * Einträge der letzten `tage`, höchstens `hoechstens` (die neuesten), älteste zuerst. Mit `bisId`
 * nur bis zu diesem Eintrag – so geht beim Senden genau der Stand der Vorschau hinaus.
 */
export function leseProtokoll(
	db: DB,
	{ tage = 30, hoechstens = 50, bisId }: { tage?: number; hoechstens?: number; bisId?: number } = {}
): Zeile[] {
	const ab = new Date(Date.now() - tage * 86_400_000);
	return db
		.select()
		.from(fehlerprotokoll)
		.where(
			and(
				gte(fehlerprotokoll.zeit, ab),
				bisId === undefined ? undefined : lte(fehlerprotokoll.id, bisId)
			)
		)
		.orderBy(desc(fehlerprotokoll.id))
		.limit(hoechstens)
		.all()
		.reverse();
}

/** Lesbarer Text; gleiche aufeinanderfolgende Fehler werden zusammengefasst („3×“). */
export function protokollAlsText(zeilen: Zeile[]): string {
	const bloecke: { kopf: string; meldung: string; anzahl: number; schluessel: string }[] = [];
	for (const z of zeilen) {
		const schluessel = `${z.quelle}\n${z.pfad}\n${z.status}\n${z.meldung}`;
		const letzter = bloecke.at(-1);
		if (letzter?.schluessel === schluessel) {
			letzter.anzahl++;
			continue;
		}
		const zeit = z.zeit.toISOString().replace('T', ' ').slice(0, 19);
		const teile = [zeit, z.quelle, z.status ? String(z.status) : '', z.pfad].filter(Boolean);
		bloecke.push({ kopf: teile.join('  '), meldung: z.meldung, anzahl: 1, schluessel });
	}
	return bloecke
		.map(
			(b) =>
				`${b.kopf}${b.anzahl > 1 ? `  (${b.anzahl}×)` : ''}\n${b.meldung
					.split('\n')
					.map((l) => `    ${l}`)
					.join('\n')}`
		)
		.join('\n\n');
}
