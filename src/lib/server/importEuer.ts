/**
 * Import aus der bisherigen EÜR-Tabelle: Ausgaben (+ Belegdateien), Finanzierungen und
 * Zahlungsdaten für importierte Rechnungen. Erst Analyse (Vorschau), dann Import in einer
 * Transaktion – alles oder nichts.
 */
import { readdirSync, rmSync } from 'node:fs';
import { leseImportDatei } from './importDatei';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import {
	ausgaben,
	dateien,
	finanzierungen,
	nummernkreise,
	rechnungen,
	zahlungen
} from './db/schema';
import { leseExcelBlaetter } from './import';
import { sha256, speichereDatei } from './dateien';
import { belegMime } from './belege';
import { zieheZaehlerNach } from './nummern';
import { protokolliere } from './aktivitaeten';
import { ZAHLUNG_IMPORT_NOTIZ } from './importRechnungen';
import { formatNummer } from '#lib/domain/nummernkreis.js';
import {
	belegNummerAusDateiname,
	parseEuerMappe,
	type AusgabeZeile,
	type EinnahmeZeile,
	type FinanzierungZeile
} from '#lib/domain/import/euerTabelle.js';

export const ZAHLUNG_TABELLE_NOTIZ = 'Zahlungsdatum aus EÜR-Tabelle übernommen';

export interface AusgabeEintrag {
	zeile: AusgabeZeile;
	nummer: string;
	aktion: 'neu' | 'belege-nachreichen' | 'vorhanden' | 'fehler';
	belege: string[];
}

export interface FinanzierungEintrag {
	zeile: FinanzierungZeile;
	aktion: 'neu' | 'vorhanden' | 'fehler';
}

export interface EinnahmeEintrag {
	zeile: EinnahmeZeile;
	aktion: 'aktualisieren' | 'zahlung-neu' | 'unveraendert' | 'uebersprungen';
	rechnungId: number | null;
	rechnungNummer: string | null;
	zahlungId: number | null;
	betragCent: number;
	grund: string;
}

const BELEG = /\.(pdf|jpe?g|png)$/i;

export async function analysiereEuerImport(db: DB, firmaId: number, ordner: string) {
	const alle = readdirSync(ordner).sort();
	const xlsx = alle.filter((d) => /\.xlsx$/i.test(d));
	const allgemein: string[] = [];
	if (xlsx.length > 1)
		allgemein.push(`Mehrere Tabellen hochgeladen – verwendet wird „${xlsx[0]}“.`);
	const mappe = xlsx.length
		? parseEuerMappe(await leseExcelBlaetter(leseImportDatei(join(ordner, xlsx[0]))))
		: { ausgaben: null, finanzierung: null, einnahmen: null };
	if (xlsx.length && !mappe.ausgaben && !mappe.finanzierung && !mappe.einnahmen)
		allgemein.push(
			'In der Tabelle wurde kein Blatt mit bekannten Spalten gefunden (z. B. „Beleg Nr.“, „Rechnungsdatum“, „Betrag brutto“).'
		);

	// Belegdateien nach Nummer gruppieren
	const belegeNachNr = new Map<number, string[]>();
	const ungenutzt: { datei: string; grund: string }[] = [];
	for (const d of alle.filter((x) => BELEG.test(x))) {
		const nr = belegNummerAusDateiname(d);
		if (nr === null) {
			ungenutzt.push({ datei: d, grund: 'keine eindeutige dreistellige Nummer im Dateinamen' });
			continue;
		}
		belegeNachNr.set(nr, [...(belegeNachNr.get(nr) ?? []), d]);
	}

	const kreis = db
		.select()
		.from(nummernkreise)
		.where(and(eq(nummernkreise.firmaId, firmaId), eq(nummernkreise.dokumenttyp, 'ausgabe')))
		.get();
	if (!kreis) throw new Error('Nummernkreis für Ausgaben fehlt');

	const ausgabenEintraege: AusgabeEintrag[] = [];
	const verwendet = new Set<number>();
	for (const z of mappe.ausgaben?.zeilen ?? []) {
		const nummer =
			z.nr === null ? z.nummerRoh : formatNummer(kreis, z.nr, z.belegdatum || '2000-01-01');
		const belege = z.nr !== null ? (belegeNachNr.get(z.nr) ?? []) : [];
		if (z.nr !== null) verwendet.add(z.nr);
		let aktion: AusgabeEintrag['aktion'] = z.fehler.length ? 'fehler' : 'neu';
		const vorhanden = db
			.select({ id: ausgaben.id })
			.from(ausgaben)
			.where(and(eq(ausgaben.firmaId, firmaId), eq(ausgaben.nummer, nummer)))
			.get();
		let neueBelege = belege;
		if (vorhanden) {
			const hashes = new Set(
				db
					.select({ h: dateien.sha256 })
					.from(dateien)
					.where(
						and(
							eq(dateien.firmaId, firmaId),
							eq(dateien.besitzerTyp, 'ausgabe'),
							eq(dateien.besitzerId, vorhanden.id)
						)
					)
					.all()
					.map((r) => r.h)
			);
			neueBelege = belege.filter((b) => !hashes.has(sha256(leseImportDatei(join(ordner, b)))));
			aktion = neueBelege.length ? 'belege-nachreichen' : 'vorhanden';
		}
		ausgabenEintraege.push({ zeile: z, nummer, aktion, belege: neueBelege });
	}
	for (const [nr, liste] of belegeNachNr)
		if (!verwendet.has(nr))
			for (const d of liste)
				ungenutzt.push({ datei: d, grund: `keine Ausgabe mit Beleg-Nr. ${nr} in der Tabelle` });

	const finanzEintraege: FinanzierungEintrag[] = (mappe.finanzierung?.zeilen ?? []).map((z) => {
		if (z.fehler.length || !z.art) return { zeile: z, aktion: 'fehler' as const };
		const vorhanden = db
			.select({ id: finanzierungen.id })
			.from(finanzierungen)
			.where(
				and(
					eq(finanzierungen.firmaId, firmaId),
					eq(finanzierungen.datum, z.datum),
					eq(finanzierungen.art, z.art),
					eq(finanzierungen.betragCent, z.betragCent)
				)
			)
			.get();
		return { zeile: z, aktion: vorhanden ? ('vorhanden' as const) : ('neu' as const) };
	});

	const einnahmenEintraege = (mappe.einnahmen?.zeilen ?? []).map((z) =>
		einnahmeAnalysieren(db, firmaId, z)
	);

	return {
		tabelle: xlsx[0] ?? null,
		blaetter: {
			ausgaben: mappe.ausgaben?.blatt ?? null,
			finanzierung: mappe.finanzierung?.blatt ?? null,
			einnahmen: mappe.einnahmen?.blatt ?? null
		},
		anzahlBelege: alle.filter((x) => BELEG.test(x)).length,
		allgemein,
		ausgaben: ausgabenEintraege,
		finanzierungen: finanzEintraege,
		einnahmen: einnahmenEintraege,
		ungenutzt
	};
}

export type EuerImportAnalyse = Awaited<ReturnType<typeof analysiereEuerImport>>;

function einnahmeAnalysieren(db: DB, firmaId: number, z: EinnahmeZeile): EinnahmeEintrag {
	const leer = { rechnungId: null, rechnungNummer: null, zahlungId: null, betragCent: 0 };
	if (z.fehler.length)
		return { zeile: z, aktion: 'uebersprungen', ...leer, grund: z.fehler.join(', ') };
	if (!z.zahlungsdatum)
		return {
			zeile: z,
			aktion: 'uebersprungen',
			...leer,
			grund: 'kein Zahlungsdatum in der Tabelle'
		};
	const r = db
		.select()
		.from(rechnungen)
		.where(and(eq(rechnungen.firmaId, firmaId), eq(rechnungen.typ, 'rechnung')))
		.all()
		.find((x) => x.nummer !== null && x.nummer.replace(/\D/g, '') === z.nummer);
	if (!r) return { zeile: z, aktion: 'uebersprungen', ...leer, grund: 'Rechnung nicht gefunden' };
	const basis = { rechnungId: r.id, rechnungNummer: r.nummer };
	const liste = db.select().from(zahlungen).where(eq(zahlungen.rechnungId, r.id)).all();
	const geschaetzt = liste.filter((p) => p.notiz === ZAHLUNG_IMPORT_NOTIZ);
	// Bestätigte (nicht vorläufige) Zahlung mit diesem Datum → nichts zu tun
	if (geschaetzt.length === 0 && liste.some((p) => p.datum === z.zahlungsdatum))
		return {
			zeile: z,
			aktion: 'unveraendert',
			...basis,
			zahlungId: null,
			betragCent: 0,
			grund: 'Zahlungsdatum stimmt bereits'
		};
	if (geschaetzt.length === 1)
		return {
			zeile: z,
			aktion: 'aktualisieren',
			...basis,
			zahlungId: geschaetzt[0].id,
			betragCent: geschaetzt[0].betragCent,
			grund:
				geschaetzt[0].datum === z.zahlungsdatum
					? 'vorläufiges Datum ist richtig – wird als bestätigt markiert'
					: `vorläufiges Datum ${geschaetzt[0].datum.split('-').reverse().join('.')} wird ersetzt`
		};
	if (geschaetzt.length > 1)
		return {
			zeile: z,
			aktion: 'uebersprungen',
			...basis,
			zahlungId: null,
			betragCent: 0,
			grund: 'mehrere vorläufige Zahlungen – bitte von Hand anpassen'
		};
	if (liste.length === 0 && r.status === 'offen') {
		if (z.bruttoCent !== r.summeBruttoCent)
			return {
				zeile: z,
				aktion: 'uebersprungen',
				...basis,
				zahlungId: null,
				betragCent: 0,
				grund:
					'Rechnung ist offen, Betrag in der Tabelle weicht ab – Zahlung bitte von Hand erfassen'
			};
		return {
			zeile: z,
			aktion: 'zahlung-neu',
			...basis,
			zahlungId: null,
			betragCent: r.summeBruttoCent,
			grund: 'Rechnung ist offen – Zahlungseingang wird erfasst'
		};
	}
	return {
		zeile: z,
		aktion: 'uebersprungen',
		...basis,
		zahlungId: null,
		betragCent: 0,
		grund:
			r.status === 'storniert'
				? 'Rechnung ist storniert'
				: 'Zahlung wurde bereits von Hand erfasst – nichts geändert'
	};
}

export async function importiereEuer(
	db: DB,
	firmaId: number,
	basis: string,
	ordner: string,
	nutzerId: number | null
) {
	const a = await analysiereEuerImport(db, firmaId, ordner);
	const ergebnis = { ausgaben: 0, belege: 0, finanzierungen: 0, zahlungsdaten: 0, zahlungen: 0 };
	db.transaction((tx) => {
		for (const e of a.ausgaben) {
			if (e.aktion !== 'neu' && e.aktion !== 'belege-nachreichen') continue;
			let id: number;
			if (e.aktion === 'neu') {
				const z = e.zeile;
				id = tx
					.insert(ausgaben)
					.values({
						firmaId,
						nummer: e.nummer,
						empfaenger: z.empfaenger,
						beschreibung: z.beschreibung,
						belegdatum: z.belegdatum,
						zahlungsdatum: z.zahlungsdatum,
						betragBruttoCent: z.bruttoCent,
						steuersatzHundertstel: z.steuersatzHundertstel,
						betragNettoCent: z.nettoCent,
						bemerkung: z.bemerkung,
						quelle: 'import'
					})
					.returning({ id: ausgaben.id })
					.get().id;
				zieheZaehlerNach(tx, firmaId, 'ausgabe', e.nummer);
				protokolliere(tx, {
					firmaId,
					bezugTyp: 'ausgabe',
					bezugId: id,
					text: `Aus EÜR-Tabelle importiert (Zeile ${z.zeile})`,
					nutzerId
				});
				ergebnis.ausgaben++;
			} else {
				id = tx
					.select({ id: ausgaben.id })
					.from(ausgaben)
					.where(and(eq(ausgaben.firmaId, firmaId), eq(ausgaben.nummer, e.nummer)))
					.get()!.id;
			}
			const schonDa = new Set<string>();
			for (const datei of e.belege) {
				const inhalt = leseImportDatei(join(ordner, datei));
				const h = sha256(inhalt);
				if (schonDa.has(h)) continue; // gleiche Datei unter zwei Namen
				schonDa.add(h);
				const mime = belegMime(inhalt);
				if (!mime) throw new Error(`${datei}: kein PDF/JPG/PNG`);
				speichereDatei(tx, basis, {
					firmaId,
					besitzerTyp: 'ausgabe',
					besitzerId: id,
					art: 'beleg',
					inhalt,
					name: datei,
					mime
				});
				ergebnis.belege++;
			}
		}
		for (const e of a.finanzierungen) {
			if (e.aktion !== 'neu' || !e.zeile.art) continue;
			tx.insert(finanzierungen)
				.values({
					firmaId,
					datum: e.zeile.datum,
					art: e.zeile.art,
					betragCent: e.zeile.betragCent,
					beschreibung: e.zeile.beschreibung,
					quelle: 'import'
				})
				.run();
			ergebnis.finanzierungen++;
		}
		for (const e of a.einnahmen) {
			if (e.aktion === 'aktualisieren' && e.zahlungId) {
				tx.update(zahlungen)
					.set({ datum: e.zeile.zahlungsdatum!, notiz: ZAHLUNG_TABELLE_NOTIZ })
					.where(eq(zahlungen.id, e.zahlungId))
					.run();
				protokolliere(tx, {
					firmaId,
					bezugTyp: 'rechnung',
					bezugId: e.rechnungId!,
					text: `Zahlungsdatum auf ${e.zeile.zahlungsdatum!.split('-').reverse().join('.')} gesetzt (aus EÜR-Tabelle)`,
					nutzerId
				});
				ergebnis.zahlungsdaten++;
			}
			if (e.aktion === 'zahlung-neu' && e.rechnungId) {
				tx.insert(zahlungen)
					.values({
						rechnungId: e.rechnungId,
						datum: e.zeile.zahlungsdatum!,
						betragCent: e.betragCent,
						notiz: ZAHLUNG_TABELLE_NOTIZ
					})
					.run();
				tx.update(rechnungen)
					.set({ status: 'bezahlt', geaendertAm: new Date() })
					.where(eq(rechnungen.id, e.rechnungId))
					.run();
				protokolliere(tx, {
					firmaId,
					bezugTyp: 'rechnung',
					bezugId: e.rechnungId,
					text: `Zahlungseingang vom ${e.zeile.zahlungsdatum!.split('-').reverse().join('.')} aus EÜR-Tabelle erfasst`,
					nutzerId
				});
				ergebnis.zahlungen++;
			}
		}
	});
	rmSync(ordner, { recursive: true, force: true });
	return ergebnis;
}
