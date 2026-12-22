import { ZAHLUNG_IMPORT_NOTIZ } from './importRechnungen';
import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import {
	artikel,
	dateien,
	einheiten,
	firmen,
	kunden,
	nummernkreise,
	positionen,
	rechnungen,
	steuerstatus,
	textbausteine,
	vorlagen,
	zahlungen,
	zahlungsbedingungen
} from './db/schema';
import { heuteIso } from '#lib/domain/datum.js';
import { formatNummer } from '#lib/domain/nummernkreis.js';
import { steuerstatusAm, type Steuerstatus } from '#lib/domain/steuer.js';
import {
	faelligkeit,
	STANDARDTEXTE,
	type Zahlungsbedingung
} from '#lib/domain/zahlungsbedingung.js';
import { formatEuro, rechnungsSummen } from '#lib/domain/geld.js';
import {
	pruefeAbschluss,
	type DokumentEingabe,
	type FirmaDaten,
	type KundeDaten,
	type PositionDaten,
	type VorlageDaten
} from '#lib/domain/rechnung.js';
import { vergibNummer } from './nummern';
import { protokolliere } from './aktivitaeten';

export type Rechnung = typeof rechnungen.$inferSelect;
type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];

// ------------------------------------------------------------------ Lesen

export function holeRechnung(db: DB, firmaId: number, id: number) {
	return db
		.select()
		.from(rechnungen)
		.where(and(eq(rechnungen.firmaId, firmaId), eq(rechnungen.id, id)))
		.get();
}

export function positionenZu(db: DB, rechnungId: number): PositionDaten[] {
	return db
		.select()
		.from(positionen)
		.where(eq(positionen.rechnungId, rechnungId))
		.orderBy(asc(positionen.pos))
		.all()
		.map(({ id: _id, rechnungId: _r, ...p }) => p);
}

export function bezahltCent(db: DB, rechnungId: number) {
	return (
		db
			.select({ s: sql<number>`coalesce(sum(${zahlungen.betragCent}), 0)` })
			.from(zahlungen)
			.where(eq(zahlungen.rechnungId, rechnungId))
			.get()?.s ?? 0
	);
}

export type ListenFilter = 'alle' | 'entwurf' | 'offen' | 'ueberfaellig' | 'bezahlt' | 'storniert';

export function listeRechnungen(db: DB, firmaId: number, heute = heuteIso()) {
	const zeilen = db
		.select({
			r: rechnungen,
			kundeFirma: kunden.firmenname,
			kundeTyp: kunden.typ,
			kundeVorname: kunden.vorname,
			kundeNachname: kunden.nachname
		})
		.from(rechnungen)
		.leftJoin(kunden, eq(rechnungen.kundeId, kunden.id))
		.where(eq(rechnungen.firmaId, firmaId))
		.orderBy(desc(sql`coalesce(${rechnungen.nummer}, 'zzzz')`), desc(rechnungen.id))
		.all();
	const ids = zeilen.map((z) => z.r.id);
	const bezahlt = new Map<number, number>();
	const zuletzt = new Map<number, { datum: string; vorlaeufig: boolean }>();
	if (ids.length) {
		for (const z of db
			.select({
				id: zahlungen.rechnungId,
				s: sql<number>`sum(${zahlungen.betragCent})`,
				datum: sql<string>`max(${zahlungen.datum})`,
				vorlaeufig: sql<number>`max(${zahlungen.notiz} = ${ZAHLUNG_IMPORT_NOTIZ})`
			})
			.from(zahlungen)
			.where(inArray(zahlungen.rechnungId, ids))
			.groupBy(zahlungen.rechnungId)
			.all()) {
			bezahlt.set(z.id, z.s);
			zuletzt.set(z.id, { datum: z.datum, vorlaeufig: z.vorlaeufig === 1 });
		}
	}
	return zeilen.map(({ r, ...k }) => {
		// Name aus Schnappschuss (abgeschlossen) oder aktuellem Kunden (Entwurf)
		const snap = r.kundeSnapshot as KundeDaten | null;
		const name = snap
			? snap.typ === 'firma'
				? snap.firmenname
				: [snap.vorname, snap.nachname].join(' ')
			: k.kundeTyp === 'firma'
				? (k.kundeFirma ?? '')
				: [k.kundeVorname, k.kundeNachname].filter(Boolean).join(' ');
		const offenCent = r.status === 'offen' ? r.summeBruttoCent - (bezahlt.get(r.id) ?? 0) : 0;
		const ueberfaellig =
			r.status === 'offen' && r.typ === 'rechnung' && !!r.faelligAm && r.faelligAm < heute;
		const z = zuletzt.get(r.id);
		return {
			...r,
			kundeName: name,
			offenCent,
			ueberfaellig,
			/** Datum der letzten Zahlung (nur bei vollständig bezahlten Rechnungen angezeigt). */
			zahlungsdatum: z?.datum ?? null,
			zahlungsdatumVorlaeufig: z?.vorlaeufig ?? false
		};
	});
}

// ------------------------------------------------------------------ Hilfsdaten

export function steuerstatusListe(db: DB, firmaId: number): Steuerstatus[] {
	return db.select().from(steuerstatus).where(eq(steuerstatus.firmaId, firmaId)).all();
}

export function istKleinunternehmerAm(db: DB, firmaId: number, datum: string) {
	return steuerstatusAm(steuerstatusListe(db, firmaId), datum)?.art !== 'regelbesteuert';
}

export function aktuelleVorlage(db: DB, firmaId: number) {
	const v = db
		.select()
		.from(vorlagen)
		.where(eq(vorlagen.firmaId, firmaId))
		.orderBy(desc(vorlagen.version))
		.get();
	if (!v) throw new Error('Keine Vorlage vorhanden');
	return v;
}

function textbaustein(
	db: DB,
	firmaId: number,
	dokumenttyp: 'rechnung' | 'storno',
	schluessel: 'einleitung' | 'schluss'
) {
	return (
		db
			.select({ t: textbausteine.text })
			.from(textbausteine)
			.where(
				and(
					eq(textbausteine.firmaId, firmaId),
					eq(textbausteine.dokumenttyp, dokumenttyp),
					eq(textbausteine.schluessel, schluessel)
				)
			)
			.get()?.t ?? ''
	);
}

export function editorDaten(db: DB, firmaId: number) {
	const kundenListe = db
		.select()
		.from(kunden)
		.where(and(eq(kunden.firmaId, firmaId), isNull(kunden.archiviertAm)))
		.orderBy(asc(kunden.firmenname), asc(kunden.nachname))
		.all();
	const artikelListe = db
		.select({ a: artikel, einheitName: einheiten.name, einheitCode: einheiten.codeUnece })
		.from(artikel)
		.leftJoin(einheiten, eq(artikel.einheitId, einheiten.id))
		.where(and(eq(artikel.firmaId, firmaId), isNull(artikel.archiviertAm)))
		.orderBy(asc(artikel.bezeichnung))
		.all()
		.map((z) => ({
			...z.a,
			einheitName: z.einheitName ?? '',
			einheitCode: z.einheitCode ?? 'H87'
		}));
	return {
		kunden: kundenListe,
		artikel: artikelListe,
		einheiten: db
			.select()
			.from(einheiten)
			.where(eq(einheiten.firmaId, firmaId))
			.orderBy(asc(einheiten.sortierung))
			.all(),
		zahlungsbedingungen: db
			.select()
			.from(zahlungsbedingungen)
			.where(eq(zahlungsbedingungen.firmaId, firmaId))
			.all()
	};
}

// ------------------------------------------------------------------ Dokumentdaten

/** Entwurf: aktuelle Stammdaten. Abgeschlossen: ausschließlich Schnappschuss. */
export function dokumentEingabe(
	db: DB,
	r: Rechnung,
	opts: { logoUrl?: string | null } = {}
): DokumentEingabe {
	const abgeschlossen = r.abgeschlossenAm !== null;
	const firma = (
		abgeschlossen ? r.firmaSnapshot : db.select().from(firmen).where(eq(firmen.id, r.firmaId)).get()
	) as FirmaDaten;
	let kunde: KundeDaten | null = null;
	if (abgeschlossen) kunde = r.kundeSnapshot as KundeDaten | null;
	else if (r.kundeId)
		kunde =
			(db.select().from(kunden).where(eq(kunden.id, r.kundeId)).get() as KundeDaten | undefined) ??
			null;
	const vorlage = (
		r.vorlageId
			? db.select().from(vorlagen).where(eq(vorlagen.id, r.vorlageId)).get()
			: aktuelleVorlage(db, r.firmaId)
	)!.konfiguration as VorlageDaten;
	const ku = abgeschlossen
		? (r.steuerstatusSnapshot as Steuerstatus | null)?.art !== 'regelbesteuert'
		: istKleinunternehmerAm(db, r.firmaId, r.rechnungsdatum);

	let stornoZu: DokumentEingabe['stornoZu'] = null;
	if (r.typ === 'storno' && r.stornoZuId) {
		const o = holeRechnung(db, r.firmaId, r.stornoZuId);
		if (o)
			stornoZu = {
				nummer: o.nummer ?? '',
				datum: o.rechnungsdatum,
				bezahlt: bezahltCent(db, o.id) > 0
			};
	}
	return {
		typ: r.typ,
		nummer: r.nummer,
		titel: r.titel,
		stornoZu,
		rechnungsdatum: r.rechnungsdatum,
		leistungVon: r.leistungVon,
		leistungBis: r.leistungBis,
		faelligAm: r.faelligAm,
		zahlungsbedingungText: r.zahlungsbedingungText,
		einleitung: r.einleitung,
		schlusstext: r.schlusstext,
		infofelder: (r.infofelder as Record<string, string> | null) ?? {},
		positionen: positionenZu(db, r.id),
		firma,
		kunde,
		vorlage,
		kleinunternehmer: ku,
		logoUrl: opts.logoUrl ?? null
	};
}

// ------------------------------------------------------------------ Schreiben

function standardBedingung(db: DB, firmaId: number) {
	return db
		.select()
		.from(zahlungsbedingungen)
		.where(and(eq(zahlungsbedingungen.firmaId, firmaId), eq(zahlungsbedingungen.istStandard, true)))
		.get();
}

function bedingungstext(b: Zahlungsbedingung | undefined) {
	if (!b) return '';
	return b.textVorlage.trim() || STANDARDTEXTE[b.art];
}

export function erstelleEntwurf(
	db: DB,
	firmaId: number,
	nutzerId: number,
	kundeId: number | null = null
) {
	const heute = heuteIso();
	const kunde = kundeId
		? db
				.select()
				.from(kunden)
				.where(and(eq(kunden.firmaId, firmaId), eq(kunden.id, kundeId)))
				.get()
		: undefined;
	const b =
		(kunde?.zahlungsbedingungId
			? db
					.select()
					.from(zahlungsbedingungen)
					.where(eq(zahlungsbedingungen.id, kunde.zahlungsbedingungId))
					.get()
			: undefined) ?? standardBedingung(db, firmaId);
	return db.transaction((tx) => {
		const r = tx
			.insert(rechnungen)
			.values({
				firmaId,
				kundeId: kunde?.id ?? null,
				rechnungsdatum: heute,
				zahlungsbedingungId: b?.id ?? null,
				zahlungsbedingungText: bedingungstext(b),
				faelligAm: b ? faelligkeit(b, heute) : null,
				einleitung: textbaustein(db, firmaId, 'rechnung', 'einleitung'),
				schlusstext: textbaustein(db, firmaId, 'rechnung', 'schluss')
			})
			.returning()
			.get();
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: r.id,
			text: 'Entwurf erstellt',
			nutzerId
		});
		return r;
	});
}

export interface EntwurfWerte {
	kundeId: number | null;
	rechnungsdatum: string;
	leistungVon: string | null;
	leistungBis: string | null;
	zahlungsbedingungId: number | null;
	titel: string;
	einleitung: string;
	schlusstext: string;
	positionen: PositionDaten[];
	/** undefined = unverändert lassen (Schalter nicht im Formular, z. B. Funktion abgeschaltet) */
	eRechnung?: boolean;
}

export class NichtBearbeitbarFehler extends Error {}

export function speichereEntwurf(db: DB, firmaId: number, id: number, w: EntwurfWerte) {
	return db.transaction((tx) => {
		const r = tx
			.select()
			.from(rechnungen)
			.where(and(eq(rechnungen.firmaId, firmaId), eq(rechnungen.id, id)))
			.get();
		if (!r) throw new Error('Rechnung nicht gefunden');
		if (r.status !== 'entwurf' || r.abgeschlossenAm)
			throw new NichtBearbeitbarFehler(
				'Abgeschlossene Rechnungen können nicht mehr geändert werden.'
			);
		if (
			w.kundeId &&
			!tx
				.select({ id: kunden.id })
				.from(kunden)
				.where(and(eq(kunden.firmaId, firmaId), eq(kunden.id, w.kundeId)))
				.get()
		)
			throw new Error('Unbekannter Kunde');
		const b = w.zahlungsbedingungId
			? tx
					.select()
					.from(zahlungsbedingungen)
					.where(
						and(
							eq(zahlungsbedingungen.firmaId, firmaId),
							eq(zahlungsbedingungen.id, w.zahlungsbedingungId)
						)
					)
					.get()
			: undefined;
		const ku = istKleinunternehmerAm(db, firmaId, w.rechnungsdatum);
		const summen = rechnungsSummen(w.positionen, ku);
		tx.update(rechnungen)
			.set({
				kundeId: w.kundeId,
				rechnungsdatum: w.rechnungsdatum,
				leistungVon: w.leistungVon,
				leistungBis: w.leistungBis,
				zahlungsbedingungId: b?.id ?? null,
				zahlungsbedingungText: bedingungstext(b),
				faelligAm: b ? faelligkeit(b, w.rechnungsdatum) : null,
				titel: w.titel || 'Rechnung',
				einleitung: w.einleitung,
				schlusstext: w.schlusstext,
				...(w.eRechnung === undefined ? {} : { eRechnung: w.eRechnung }),
				summeNettoCent: summen.nettoCent,
				summeSteuerCent: summen.steuerCent,
				summeBruttoCent: summen.bruttoCent,
				geaendertAm: new Date()
			})
			.where(eq(rechnungen.id, id))
			.run();
		tx.delete(positionen).where(eq(positionen.rechnungId, id)).run();
		if (w.positionen.length)
			tx.insert(positionen)
				.values(w.positionen.map((p) => ({ ...p, rechnungId: id })))
				.run();
	});
}

export function loescheEntwurf(db: DB, firmaId: number, id: number) {
	const r = holeRechnung(db, firmaId, id);
	if (!r) return;
	if (r.status !== 'entwurf' || r.nummer)
		throw new NichtBearbeitbarFehler('Nur Entwürfe können gelöscht werden.');
	db.delete(rechnungen).where(eq(rechnungen.id, id)).run();
}

/**
 * Schließt eine Rechnung ab: Nummer vergeben, Firmen-/Kunden-/Steuerdaten und Vorlage einfrieren.
 * Danach ist die Rechnung unveränderlich.
 *
 * Alles geschieht in einer Transaktion – auch `imVorgang` (z. B. die E-Rechnung archivieren). Bricht
 * etwas ab, bleibt der Entwurf ohne Nummer; eine halb abgeschlossene Rechnung gibt es nicht.
 * Mit `vorgang` ist der Aufruf wiederholbar: Dieselbe Kennung liefert dasselbe Ergebnis, statt
 * „bereits abgeschlossen“ zu melden (doppelter Klick, erneut gesendete Anfrage).
 */
export function schliesseAb(
	db: DB,
	firmaId: number,
	id: number,
	nutzerId: number,
	optionen: { vorgang?: string; imVorgang?: (tx: Tx) => void } = {}
) {
	const r = holeRechnung(db, firmaId, id);
	if (!r) throw new Error('Rechnung nicht gefunden');
	if (r.status !== 'entwurf') {
		if (optionen.vorgang && r.abschlussVorgang === optionen.vorgang && r.nummer)
			return { ok: true as const, nummer: r.nummer, warnungen: [], wiederholt: true };
		throw new NichtBearbeitbarFehler('Die Rechnung ist bereits abgeschlossen.');
	}
	const eingabe = dokumentEingabe(db, r);
	const pruefung = pruefeAbschluss(eingabe);
	if (!pruefung.ok)
		return { ok: false as const, fehler: pruefung.fehler, warnungen: pruefung.warnungen };
	const vorlage = aktuelleVorlage(db, firmaId);
	const status = steuerstatusAm(steuerstatusListe(db, firmaId), r.rechnungsdatum);
	const nummer = db.transaction((tx) => {
		const nr = vergibNummer(tx, firmaId, 'rechnung', r.rechnungsdatum);
		const geaendert = tx
			.update(rechnungen)
			.set({
				nummer: nr,
				// Über 0 € ist nichts zu zahlen
				status: r.summeBruttoCent === 0 ? 'bezahlt' : 'offen',
				firmaSnapshot: eingabe.firma,
				kundeSnapshot: eingabe.kunde,
				steuerstatusSnapshot: status,
				vorlageId: vorlage.id,
				abgeschlossenAm: new Date(),
				abschlussVorgang: optionen.vorgang ?? null,
				geaendertAm: new Date()
			})
			.where(and(eq(rechnungen.id, id), eq(rechnungen.status, 'entwurf')))
			.run();
		// Inzwischen anderweitig abgeschlossen: Nummer nicht verbrauchen (Rollback der Transaktion)
		if (geaendert.changes !== 1)
			throw new NichtBearbeitbarFehler('Die Rechnung ist bereits abgeschlossen.');
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: id,
			text: `Rechnung ${nr} abgeschlossen`,
			nutzerId
		});
		optionen.imVorgang?.(tx);
		return nr;
	});
	return { ok: true as const, nummer, warnungen: pruefung.warnungen, wiederholt: false };
}

// ------------------------------------------------------------------ Zahlungen

export class AktionNichtMoeglich extends Error {}
/** Die Zahlung ist möglich, sieht aber nach einem Versehen aus: erst nach Bestätigung buchen. */
export class ZahlungBestaetigen extends AktionNichtMoeglich {}

export function zahlungenZu(db: DB, rechnungId: number) {
	return db
		.select()
		.from(zahlungen)
		.where(eq(zahlungen.rechnungId, rechnungId))
		.orderBy(asc(zahlungen.datum), asc(zahlungen.id))
		.all();
}

/** Vollständig bezahlt? Bei negativem Rechnungsbetrag (Gutschrift) zählt die Auszahlung. */
const istBezahlt = (bezahlt: number, brutto: number) =>
	brutto < 0 ? bezahlt <= brutto : bezahlt >= brutto;

const alsEuro = (cent: number) => formatEuro(cent).replace('\u00a0', ' ');

/**
 * Zahlung erfassen; bei vollständiger Zahlung wird die Rechnung „bezahlt“.
 *
 * Mit `vorgang` (eine beim Laden der Seite vergebene Kennung) ist der Aufruf wiederholbar: Dieselbe
 * Kennung mit denselben Angaben bucht nur einmal, mit anderen Angaben wird sie abgelehnt. Eine
 * Überzahlung oder eine zweite Zahlung mit gleichem Datum und Betrag braucht `bestaetigt`.
 * Bei negativem Rechnungsbetrag ist die Zahlung eine Auszahlung und ebenfalls negativ.
 */
export function erfasseZahlung(
	db: DB,
	firmaId: number,
	id: number,
	z: { datum: string; betragCent: number; notiz: string },
	nutzerId: number | null,
	optionen: { vorgang?: string; bestaetigt?: boolean } = {}
) {
	const r = holeRechnung(db, firmaId, id);
	if (!r) throw new Error('Rechnung nicht gefunden');
	if (r.typ !== 'rechnung' || (r.status !== 'offen' && r.status !== 'bezahlt'))
		throw new AktionNichtMoeglich('Für diese Rechnung kann keine Zahlung erfasst werden.');
	const gutschrift = r.summeBruttoCent < 0;
	if (gutschrift ? !(z.betragCent < 0) : !(z.betragCent > 0))
		throw new AktionNichtMoeglich(
			gutschrift
				? 'Der Rechnungsbetrag ist negativ – bitte die Auszahlung mit Minus eingeben.'
				: 'Der Betrag muss größer als 0 sein.'
		);
	const vorgang = optionen.vorgang || null;
	return db.transaction((tx) => {
		const bisher = tx.select().from(zahlungen).where(eq(zahlungen.rechnungId, id)).all();
		const vorher = bisher.reduce((s, x) => s + x.betragCent, 0);
		const schonDa = vorgang
			? tx.select().from(zahlungen).where(eq(zahlungen.vorgang, vorgang)).get()
			: undefined;
		if (schonDa) {
			const gleich =
				schonDa.rechnungId === id &&
				schonDa.datum === z.datum &&
				schonDa.betragCent === z.betragCent &&
				schonDa.notiz === z.notiz;
			if (!gleich)
				throw new AktionNichtMoeglich(
					'Diese Zahlung ist schon mit anderen Angaben gespeichert. Bitte die Seite neu öffnen und die erfassten Zahlungen prüfen.'
				);
			return { status: r.status, bezahltCent: vorher, wiederholt: true };
		}
		const summe = vorher + z.betragCent;
		if (!optionen.bestaetigt) {
			const zuViel = gutschrift ? r.summeBruttoCent - summe : summe - r.summeBruttoCent;
			const offen = gutschrift ? vorher - r.summeBruttoCent : r.summeBruttoCent - vorher;
			if (zuViel > 0)
				throw new ZahlungBestaetigen(
					`Damit wären ${alsEuro(zuViel)} mehr bezahlt als berechnet (offen sind ${alsEuro(Math.max(0, offen))}).`
				);
			if (bisher.some((x) => x.datum === z.datum && x.betragCent === z.betragCent))
				throw new ZahlungBestaetigen('Eine Zahlung mit diesem Datum und Betrag ist schon erfasst.');
		}
		tx.insert(zahlungen)
			.values({ rechnungId: id, ...z, vorgang })
			.run();
		const status = istBezahlt(summe, r.summeBruttoCent) ? 'bezahlt' : 'offen';
		tx.update(rechnungen)
			.set({ status, geaendertAm: new Date() })
			.where(eq(rechnungen.id, id))
			.run();
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: id,
			text: `Zahlung über ${alsEuro(z.betragCent)} vom ${z.datum.split('-').reverse().join('.')} erfasst`,
			nutzerId
		});
		return { status, bezahltCent: summe, wiederholt: false };
	});
}

export function loescheZahlung(
	db: DB,
	firmaId: number,
	rechnungId: number,
	zahlungId: number,
	nutzerId: number | null
) {
	const r = holeRechnung(db, firmaId, rechnungId);
	if (!r) throw new Error('Rechnung nicht gefunden');
	if (r.typ === 'rechnung' && r.status === 'storniert')
		return loescheErstattung(db, firmaId, rechnungId, zahlungId, nutzerId);
	// Entwürfe und Stornorechnungen haben keine Zahlungen – ihr Status darf sich hier nie ändern
	if (r.typ !== 'rechnung' || (r.status !== 'offen' && r.status !== 'bezahlt'))
		throw new AktionNichtMoeglich('Zu dieser Rechnung gibt es keine Zahlungen.');
	db.transaction((tx) => {
		const geloescht = tx
			.delete(zahlungen)
			.where(and(eq(zahlungen.id, zahlungId), eq(zahlungen.rechnungId, rechnungId)))
			.run();
		if (geloescht.changes !== 1)
			throw new AktionNichtMoeglich('Diese Zahlung gibt es nicht (mehr).');
		const summe = tx
			.select({ s: sql<number>`coalesce(sum(${zahlungen.betragCent}), 0)` })
			.from(zahlungen)
			.where(eq(zahlungen.rechnungId, rechnungId))
			.get()!.s;
		tx.update(rechnungen)
			.set({
				status: istBezahlt(summe, r.summeBruttoCent) ? 'bezahlt' : 'offen',
				geaendertAm: new Date()
			})
			.where(eq(rechnungen.id, rechnungId))
			.run();
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: rechnungId,
			text: 'Zahlung gelöscht',
			nutzerId
		});
	});
}

// ------------------------------------------------------------------ Erstattung nach Storno

/**
 * Was von einer stornierten Rechnung noch zu erstatten ist: eingegangene Zahlungen abzüglich der
 * Erstattungen. Bei Importen können Erstattungen auch an der Stornorechnung stehen.
 */
export function offeneErstattungCent(db: DB, firmaId: number, r: Rechnung) {
	if (r.typ !== 'rechnung' || r.status !== 'storniert') return 0;
	const storno = stornoZu(db, firmaId, r.id);
	return Math.max(0, bezahltCent(db, r.id) + (storno ? bezahltCent(db, storno.id) : 0));
}

/**
 * Erstattung zu einer stornierten, schon bezahlten Rechnung: negative Zahlung am Original. Sie mindert
 * die Einnahmen in EÜR und DATEV-Export im Jahr der Erstattung (Abflussprinzip); die ursprüngliche
 * Einnahme bleibt, wo sie zugeflossen ist. `vorgang` wie bei `erfasseZahlung`.
 */
export function erfasseErstattung(
	db: DB,
	firmaId: number,
	id: number,
	z: { datum: string; betragCent: number; notiz: string },
	nutzerId: number | null,
	vorgang: string | null = null
) {
	const r = holeRechnung(db, firmaId, id);
	if (!r) throw new Error('Rechnung nicht gefunden');
	if (r.typ !== 'rechnung' || r.status !== 'storniert')
		throw new AktionNichtMoeglich('Erstattungen gibt es nur zu stornierten Rechnungen.');
	if (!(z.betragCent > 0)) throw new AktionNichtMoeglich('Der Betrag muss größer als 0 sein.');
	db.transaction((tx) => {
		const schonDa = vorgang
			? tx.select().from(zahlungen).where(eq(zahlungen.vorgang, vorgang)).get()
			: undefined;
		if (schonDa) {
			if (
				schonDa.rechnungId === id &&
				schonDa.datum === z.datum &&
				schonDa.betragCent === -z.betragCent &&
				schonDa.notiz === z.notiz
			)
				return;
			throw new AktionNichtMoeglich(
				'Diese Erstattung ist schon mit anderen Angaben gespeichert. Bitte die Seite neu öffnen und die Zahlungen prüfen.'
			);
		}
		const offen = offeneErstattungCent(db, firmaId, r);
		if (z.betragCent > offen)
			throw new AktionNichtMoeglich(
				`Zu erstatten sind höchstens ${alsEuro(offen)} – mehr ist zu dieser Rechnung nicht eingegangen.`
			);
		tx.insert(zahlungen)
			.values({ rechnungId: id, ...z, betragCent: -z.betragCent, vorgang })
			.run();
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: id,
			text: `Erstattung über ${alsEuro(z.betragCent)} vom ${z.datum.split('-').reverse().join('.')} erfasst`,
			nutzerId
		});
	});
}

/** Nach dem Storno lassen sich nur Erstattungen wieder entfernen, eingegangene Zahlungen nicht */
function loescheErstattung(
	db: DB,
	firmaId: number,
	rechnungId: number,
	zahlungId: number,
	nutzerId: number | null
) {
	db.transaction((tx) => {
		const geloescht = tx
			.delete(zahlungen)
			.where(
				and(
					eq(zahlungen.id, zahlungId),
					eq(zahlungen.rechnungId, rechnungId),
					lt(zahlungen.betragCent, 0)
				)
			)
			.run();
		if (geloescht.changes !== 1)
			throw new AktionNichtMoeglich(
				'Bei stornierten Rechnungen lassen sich nur Erstattungen löschen.'
			);
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: rechnungId,
			text: 'Erstattung gelöscht',
			nutzerId
		});
	});
}

// ------------------------------------------------------------------ Storno

export function stornoZu(db: DB, firmaId: number, originalId: number) {
	return db
		.select()
		.from(rechnungen)
		.where(
			and(
				eq(rechnungen.firmaId, firmaId),
				eq(rechnungen.stornoZuId, originalId),
				eq(rechnungen.typ, 'storno')
			)
		)
		.get();
}

/**
 * Storniert eine abgeschlossene Rechnung: erzeugt die Stornorechnung „<Nr>-S“ mit negativen Beträgen
 * (heutiges Datum, aktuelle eigene Firmendaten, Empfänger wie im Original) und markiert das Original als storniert.
 */
export function storniere(
	db: DB,
	firmaId: number,
	id: number,
	grund: string,
	nutzerId: number | null
) {
	const o = holeRechnung(db, firmaId, id);
	if (!o) throw new Error('Rechnung nicht gefunden');
	if (o.typ !== 'rechnung' || !o.nummer || (o.status !== 'offen' && o.status !== 'bezahlt'))
		throw new AktionNichtMoeglich(
			'Nur abgeschlossene, nicht stornierte Rechnungen können storniert werden.'
		);
	const heute = heuteIso();
	const firma = db.select().from(firmen).where(eq(firmen.id, firmaId)).get()!;
	const vorlage = aktuelleVorlage(db, firmaId);
	let pos = positionenZu(db, o.id);
	if (pos.length === 0) {
		// Importierte Rechnung ohne Positionen: eine Sammelposition über den Gesamtbetrag
		pos = [
			{
				pos: 1,
				artikelId: null,
				artikelnummer: '',
				bezeichnung: `Stornierung der Rechnung ${o.nummer} vom ${o.rechnungsdatum.split('-').reverse().join('.')}`,
				beschreibung: '',
				mengeZehntausendstel: 10000,
				einheitName: '',
				einheitCode: 'C62',
				einzelpreisCent: o.summeNettoCent || o.summeBruttoCent,
				rabattHundertstel: 0,
				steuersatzHundertstel: 0,
				steuerkategorie: 'E',
				gesamtNettoCent: o.summeNettoCent || o.summeBruttoCent
			}
		];
	}
	const negativ = pos.map((p) => ({
		...p,
		einzelpreisCent: -p.einzelpreisCent,
		gesamtNettoCent: -p.gesamtNettoCent
	}));
	return db.transaction((tx) => {
		const s = tx
			.insert(rechnungen)
			.values({
				firmaId,
				typ: 'storno',
				status: 'storniert',
				nummer: `${o.nummer}-S`,
				kundeId: o.kundeId,
				rechnungsdatum: heute,
				leistungVon: o.leistungVon,
				leistungBis: o.leistungBis,
				titel: 'Stornorechnung',
				einleitung: textbaustein(db, firmaId, 'storno', 'einleitung'),
				schlusstext: '',
				summeNettoCent: -o.summeNettoCent,
				summeSteuerCent: -o.summeSteuerCent,
				summeBruttoCent: -o.summeBruttoCent,
				firmaSnapshot: firma,
				kundeSnapshot: o.kundeSnapshot,
				steuerstatusSnapshot: o.steuerstatusSnapshot,
				vorlageId: vorlage.id,
				abgeschlossenAm: new Date(),
				stornoZuId: o.id,
				stornogrund: grund.trim(),
				// Storno einer E-Rechnung wird ebenfalls als E-Rechnung ausgestellt
				eRechnung: Boolean(o.xmlDateiId)
			})
			.returning()
			.get();
		tx.insert(positionen)
			.values(negativ.map((p) => ({ ...p, rechnungId: s.id })))
			.run();
		tx.update(rechnungen)
			.set({ status: 'storniert', geaendertAm: new Date() })
			.where(eq(rechnungen.id, o.id))
			.run();
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: o.id,
			text: `Storniert durch ${s.nummer}${grund.trim() ? ` – ${grund.trim()}` : ''}`,
			nutzerId
		});
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: s.id,
			text: `Stornorechnung zu ${o.nummer} erstellt`,
			nutzerId
		});
		return s;
	});
}

// ------------------------------------------------------------------ Kopieren

export function kopiere(db: DB, firmaId: number, id: number, nutzerId: number) {
	const o = holeRechnung(db, firmaId, id);
	if (!o) throw new Error('Rechnung nicht gefunden');
	const neu = erstelleEntwurf(db, firmaId, nutzerId, o.kundeId);
	const pos = positionenZu(db, o.id).map((p) => ({
		...p,
		einzelpreisCent: Math.abs(p.einzelpreisCent),
		gesamtNettoCent: Math.abs(p.gesamtNettoCent)
	}));
	const ku = istKleinunternehmerAm(db, firmaId, neu.rechnungsdatum);
	const summen = rechnungsSummen(pos, ku);
	db.transaction((tx) => {
		tx.update(rechnungen)
			.set({
				titel: o.typ === 'storno' ? 'Rechnung' : o.titel,
				eRechnung: o.eRechnung,
				einleitung: o.typ === 'storno' ? neu.einleitung : o.einleitung,
				schlusstext: o.typ === 'storno' ? neu.schlusstext : o.schlusstext,
				summeNettoCent: summen.nettoCent,
				summeSteuerCent: summen.steuerCent,
				summeBruttoCent: summen.bruttoCent
			})
			.where(eq(rechnungen.id, neu.id))
			.run();
		if (pos.length)
			tx.insert(positionen)
				.values(pos.map((p) => ({ ...p, rechnungId: neu.id })))
				.run();
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: neu.id,
			text: `Kopie von ${o.nummer ?? 'Entwurf'}`,
			nutzerId
		});
	});
	return neu;
}

// ------------------------------------------------------------------ Abschluss zurücknehmen

/**
 * Merkt den ersten Abruf von PDF oder XML einer abgeschlossenen Rechnung. Danach hat die Rechnung
 * das Programm verlassen (oder kann es haben): keine Rücknahme mehr, nur noch Storno.
 */
/**
 * Laufende Ausgaben (PDF wird gerade erzeugt): Solange sie laufen, ist keine Rücknahme möglich –
 * sonst könnte ein PDF mit einer inzwischen wieder freien Nummer entstehen (ChatGPT-Prüfbericht
 * P1-02). Der Server läuft in einem Prozess (Einzelinstanz der Desktop-App), deshalb genügt das hier.
 */
const laufendeAusgaben = new Map<number, number>();
export function beginneAusgabe(id: number) {
	laufendeAusgaben.set(id, (laufendeAusgaben.get(id) ?? 0) + 1);
	let offen = true;
	return () => {
		if (!offen) return;
		offen = false;
		const n = (laufendeAusgaben.get(id) ?? 1) - 1;
		if (n > 0) laufendeAusgaben.set(id, n);
		else laufendeAusgaben.delete(id);
	};
}

export function markiereAusgegeben(db: DB, id: number) {
	db.update(rechnungen)
		.set({ ausgegebenAm: new Date() })
		.where(and(eq(rechnungen.id, id), isNull(rechnungen.ausgegebenAm)))
		.run();
}

/**
 * Macht einen versehentlichen Abschluss rückgängig – nur ohne Spuren nach außen:
 * zuletzt vergebene Nummer, weder PDF noch XML abgerufen, keine Zahlung, nicht importiert, nicht storniert.
 */
export function pruefeZuruecknehmen(db: DB, firmaId: number, r: Rechnung): string | null {
	// Rechnungen über 0 € gelten mit dem Abschluss als bezahlt
	const offen = r.status === 'offen' || (r.status === 'bezahlt' && r.summeBruttoCent === 0);
	if (r.typ !== 'rechnung' || !offen || !r.nummer) return 'Nur offene, abgeschlossene Rechnungen.';
	if (r.quelle === 'import') return 'Importierte Rechnungen können nicht zurückgenommen werden.';
	if (laufendeAusgaben.has(r.id))
		return 'Gerade wird das PDF dieser Rechnung erzeugt – danach gilt sie als ausgegeben, bitte stornieren.';
	if (r.ausgegebenAm || r.pdfDateiId)
		return 'Die Rechnung wurde bereits ausgegeben (PDF oder E-Rechnung heruntergeladen, angezeigt oder gedruckt) – bitte stornieren.';
	if (bezahltCent(db, r.id) !== 0) return 'Es sind bereits Zahlungen erfasst.';
	const k = db
		.select()
		.from(nummernkreise)
		.where(and(eq(nummernkreise.firmaId, firmaId), eq(nummernkreise.dokumenttyp, 'rechnung')))
		.get()!;
	if (formatNummer(k, k.naechsteNr - 1, r.rechnungsdatum) !== r.nummer)
		return 'Nach dieser Rechnung wurden bereits weitere Nummern vergeben – bitte stornieren.';
	return null;
}

export function nimmAbschlussZurueck(db: DB, firmaId: number, id: number, nutzerId: number | null) {
	const r = holeRechnung(db, firmaId, id);
	if (!r) throw new Error('Rechnung nicht gefunden');
	const grund = pruefeZuruecknehmen(db, firmaId, r);
	if (grund) throw new AktionNichtMoeglich(grund);
	db.transaction((tx) => {
		// Vorbedingungen im selben Schreibvorgang erneut prüfen (Stand kann sich geändert haben)
		const jetzt = holeRechnung(db, firmaId, id);
		const grundJetzt = jetzt ? pruefeZuruecknehmen(db, firmaId, jetzt) : 'Rechnung nicht gefunden';
		if (grundJetzt || jetzt?.nummer !== r.nummer || jetzt?.abschlussVorgang !== r.abschlussVorgang)
			throw new AktionNichtMoeglich(grundJetzt ?? 'Die Rechnung wurde inzwischen geändert.');
		tx.update(nummernkreise)
			.set({ naechsteNr: sql`${nummernkreise.naechsteNr} - 1` })
			.where(and(eq(nummernkreise.firmaId, firmaId), eq(nummernkreise.dokumenttyp, 'rechnung')))
			.run();
		const zurueck = tx
			.update(rechnungen)
			.set({
				nummer: null,
				status: 'entwurf',
				firmaSnapshot: null,
				kundeSnapshot: null,
				steuerstatusSnapshot: null,
				vorlageId: null,
				abgeschlossenAm: null,
				abschlussVorgang: null,
				xmlDateiId: null,
				geaendertAm: new Date()
			})
			.where(
				and(
					eq(rechnungen.id, id),
					eq(rechnungen.status, r.status),
					isNull(rechnungen.ausgegebenAm),
					isNull(rechnungen.pdfDateiId)
				)
			)
			.run();
		if (zurueck.changes !== 1)
			throw new AktionNichtMoeglich('Die Rechnung wurde inzwischen geändert.');
		// Das beim Abschluss archivierte XML hat nie jemand abgerufen (sonst wäre die Rücknahme
		// gesperrt) und passt nach einer Änderung nicht mehr. Die Datei selbst wandert beim
		// Aufräumen als verwaist in den Papierkorb.
		if (r.xmlDateiId) tx.delete(dateien).where(eq(dateien.id, r.xmlDateiId)).run();
		protokolliere(tx, {
			firmaId,
			bezugTyp: 'rechnung',
			bezugId: id,
			text: `Abschluss zurückgenommen – Nummer ${r.nummer} wieder frei`,
			nutzerId
		});
	});
}
