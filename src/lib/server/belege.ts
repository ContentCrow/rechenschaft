import { and, asc, eq, inArray } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { dateien } from './db/schema';
import { entferneAusAblage, leseDatei, sha256, speichereDatei } from './dateien';
import { endung, istGenerischerName, sichererName } from './dateiname';
import { protokolliere } from './aktivitaeten';
import { erkenneERechnung, istERechnungXml } from './erechnung';
import type { ERechnungFund } from '#lib/domain/erechnung.js';

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];
export type BelegBesitzer = 'ausgabe' | 'anlage' | 'finanzierung';

export const MAX_BELEG_BYTES = 15 * 1024 * 1024;
export const BELEG_ENDUNGEN = /\.(pdf|jpe?g|png|xml)$/i;

/** Dateityp am Inhalt erkennen – die Endung allein reicht nicht. */
export function belegMime(inhalt: Buffer): string | null {
	if (inhalt.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
	if (inhalt[0] === 0xff && inhalt[1] === 0xd8 && inhalt[2] === 0xff) return 'image/jpeg';
	if (inhalt.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
		return 'image/png';
	// E-Rechnung als reines XML (XRechnung); andere XML-Dateien werden nicht angenommen
	if (istERechnungXml(inhalt)) return 'application/xml';
	return null;
}

export interface BelegEingang {
	name: string;
	inhalt: Buffer;
}

/** Prüft hochgeladene Dateien; liefert Fehlertext oder null. */
export function pruefeBelege(liste: BelegEingang[]): string | null {
	for (const b of liste) {
		if (b.inhalt.length === 0) return `${b.name}: Datei ist leer.`;
		if (b.inhalt.length > MAX_BELEG_BYTES) return `${b.name}: größer als 15 MB.`;
		if (!belegMime(b.inhalt)) return `${b.name}: nur PDF, JPG, PNG oder E-Rechnung (XML).`;
	}
	return null;
}

/** Dateien aus einem Formular (Feld „belege“, Mehrfachauswahl) lesen. */
export async function belegeAusFormular(f: FormData): Promise<BelegEingang[]> {
	const liste: BelegEingang[] = [];
	for (const d of f.getAll('belege'))
		if (d instanceof File && d.size > 0)
			liste.push({ name: d.name, inhalt: Buffer.from(await d.arrayBuffer()) });
	return liste;
}

/**
 * Speichert Belege. Inhaltsgleiche Dateien (gleiche SHA-256), die an diesem Datensatz schon
 * hängen oder doppelt ausgewählt wurden, werden übersprungen – unabhängig vom Dateinamen.
 * Gleiche Namen mit anderem Inhalt werden NICHT überschrieben, sondern zusätzlich abgelegt.
 */
export function speichereBelege(
	tx: DB | Tx,
	basis: string,
	firmaId: number,
	besitzerTyp: BelegBesitzer,
	besitzerId: number,
	liste: BelegEingang[],
	/** Ersatzname für nichtssagende Dateinamen (z. B. Kamerafotos), etwa „001_Netcup_2025-09-20“. */
	namensVorschlag?: string
) {
	let laufend = tx
		.select({ id: dateien.id })
		.from(dateien)
		.where(
			and(
				eq(dateien.firmaId, firmaId),
				eq(dateien.besitzerTyp, besitzerTyp),
				eq(dateien.besitzerId, besitzerId)
			)
		)
		.all().length;
	const vorhanden = new Set(
		tx
			.select({ h: dateien.sha256 })
			.from(dateien)
			.where(
				and(
					eq(dateien.firmaId, firmaId),
					eq(dateien.besitzerTyp, besitzerTyp),
					eq(dateien.besitzerId, besitzerId)
				)
			)
			.all()
			.map((r) => r.h)
	);
	const gespeichert: string[] = [];
	const doppelt: string[] = [];
	for (const b of liste) {
		const h = sha256(b.inhalt);
		if (vorhanden.has(h)) {
			doppelt.push(b.name);
			continue;
		}
		vorhanden.add(h);
		const mime = belegMime(b.inhalt)!;
		laufend++;
		const name =
			namensVorschlag && istGenerischerName(b.name)
				? `${sichererName(namensVorschlag)}${laufend > 1 ? `_${laufend}` : ''}${endung(b.name, mime)}`
				: b.name;
		speichereDatei(tx, basis, {
			firmaId,
			besitzerTyp,
			besitzerId,
			art: 'beleg',
			inhalt: b.inhalt,
			name,
			mime
		});
		gespeichert.push(name);
	}
	return { gespeichert, doppelt };
}

export function belegeZu(db: DB, firmaId: number, besitzerTyp: BelegBesitzer, besitzerId: number) {
	return db
		.select({
			id: dateien.id,
			originalName: dateien.originalName,
			mime: dateien.mime,
			groesse: dateien.groesse,
			erstelltAm: dateien.erstelltAm
		})
		.from(dateien)
		.where(
			and(
				eq(dateien.firmaId, firmaId),
				eq(dateien.besitzerTyp, besitzerTyp),
				eq(dateien.besitzerId, besitzerId),
				eq(dateien.art, 'beleg')
			)
		)
		.orderBy(asc(dateien.id))
		.all();
}

/** Anzahl Belege je Besitzer – für die Büroklammer in Listen. */
export function belegAnzahl(
	db: DB,
	firmaId: number,
	besitzerTyp: BelegBesitzer,
	ids: number[]
): Map<number, number> {
	const m = new Map<number, number>();
	if (ids.length === 0) return m;
	const zeilen = db
		.select({ id: dateien.besitzerId })
		.from(dateien)
		.where(
			and(
				eq(dateien.firmaId, firmaId),
				eq(dateien.besitzerTyp, besitzerTyp),
				eq(dateien.art, 'beleg'),
				inArray(dateien.besitzerId, ids)
			)
		)
		.all();
	for (const z of zeilen) m.set(z.id, (m.get(z.id) ?? 0) + 1);
	return m;
}

/** Entfernt einen falsch zugeordneten Beleg (Datensatz und Datei) und protokolliert es. */
export function entferneBeleg(
	db: DB,
	basis: string,
	firmaId: number,
	besitzerTyp: BelegBesitzer,
	besitzerId: number,
	dateiId: number,
	nutzerId: number | null
) {
	const d = db
		.select()
		.from(dateien)
		.where(
			and(
				eq(dateien.id, dateiId),
				eq(dateien.firmaId, firmaId),
				eq(dateien.besitzerTyp, besitzerTyp),
				eq(dateien.besitzerId, besitzerId),
				eq(dateien.art, 'beleg')
			)
		)
		.get();
	if (!d) throw new Error('Beleg nicht gefunden.');
	db.transaction((tx) => {
		tx.delete(dateien).where(eq(dateien.id, d.id)).run();
		protokolliere(tx, {
			firmaId,
			bezugTyp: besitzerTyp,
			bezugId: besitzerId,
			text: `Beleg „${d.originalName}“ entfernt (SHA-256 ${d.sha256.slice(0, 12)}…)`,
			nutzerId
		});
	});
	entferneAusAblage(basis, d.pfad);
}

/** Alle Belege eines Besitzers löschen (beim Löschen des Datensatzes). */
export function loescheAlleBelege(
	tx: DB | Tx,
	basis: string,
	firmaId: number,
	besitzerTyp: BelegBesitzer,
	besitzerId: number
) {
	const liste = tx
		.select()
		.from(dateien)
		.where(
			and(
				eq(dateien.firmaId, firmaId),
				eq(dateien.besitzerTyp, besitzerTyp),
				eq(dateien.besitzerId, besitzerId)
			)
		)
		.all();
	tx.delete(dateien)
		.where(
			and(
				eq(dateien.firmaId, firmaId),
				eq(dateien.besitzerTyp, besitzerTyp),
				eq(dateien.besitzerId, besitzerId)
			)
		)
		.run();
	return () => {
		for (const d of liste) {
			entferneAusAblage(basis, d.pfad);
		}
	};
}

/**
 * E-Rechnungsdaten zu gespeicherten Belegen (XML oder ZUGFeRD-PDF), je Datei-ID. Wird beim Anzeigen
 * aus dem unveränderten Original gelesen – gespeichert wird nur die Datei selbst.
 */
export async function eRechnungenZu(
	db: DB,
	basis: string,
	belege: { id: number; mime: string }[]
): Promise<Record<number, ERechnungFund>> {
	const ergebnis: Record<number, ERechnungFund> = {};
	for (const b of belege) {
		if (b.mime !== 'application/xml' && b.mime !== 'application/pdf') continue;
		try {
			const fund = await erkenneERechnung(leseDatei(db, basis, b.id).inhalt, b.mime);
			if (fund) ergebnis[b.id] = fund;
		} catch {
			// Datei fehlt oder ist nicht lesbar – wird in der Belegliste ohnehin sichtbar
		}
	}
	return ergebnis;
}
