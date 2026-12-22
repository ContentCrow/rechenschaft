/**
 * Angebote: Aufbau wie Rechnungen (Positionen, Vorlage, PDF), aber eigener Bestand – sie zählen
 * nie für EÜR, Kleinunternehmergrenze oder offene Posten. Ablauf:
 * Entwurf → abschließen (Nummer, Schnappschuss) → angenommen (Datum, Rechnung) | abgelehnt.
 * „Abgelaufen“ ist kein gespeicherter Status, sondern offen + Gültigkeit überschritten.
 */
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import {
	angebotPositionen,
	angebote,
	firmen,
	kunden,
	rechnungen,
	textbausteine,
	vorlagen,
	zahlungsbedingungen
} from './db/schema';
import {
	aktuelleVorlage,
	erstelleEntwurf,
	holeRechnung,
	istKleinunternehmerAm,
	speichereEntwurf,
	steuerstatusListe
} from './rechnungen';
import { vergibNummer } from './nummern';
import { kundenName } from '#lib/domain/kunde.js';
import { addiereTage, formatDatum, heuteIso, istIsoDatum } from '#lib/domain/datum.js';
import { rechnungsSummen } from '#lib/domain/geld.js';
import { steuerstatusAm, type Steuerstatus } from '#lib/domain/steuer.js';
import {
	pruefeAbschluss,
	type DokumentEingabe,
	type FirmaDaten,
	type KundeDaten,
	type PositionDaten,
	type VorlageDaten
} from '#lib/domain/rechnung.js';

export type Angebot = typeof angebote.$inferSelect;
export type AngebotStatus = 'entwurf' | 'offen' | 'abgelaufen' | 'angenommen' | 'abgelehnt';
export const STANDARD_GUELTIG_TAGE = 14;

export class AngebotNichtBearbeitbar extends Error {}

export const STANDARD_TEXTE = {
	einleitung:
		'vielen Dank für Ihre Anfrage. Wie besprochen biete ich Ihnen hiermit die folgenden Leistungen an:',
	hinweise: 'Preisänderungen vorbehalten.',
	schluss: 'Freundliche Grüße\n{unterschrift}\n{inhaber}'
};

/** Anzeigestatus inkl. „abgelaufen“. */
export function anzeigeStatus(a: Pick<Angebot, 'status' | 'gueltigBis'>, heute = heuteIso()) {
	if (a.status === 'offen' && a.gueltigBis && a.gueltigBis < heute) return 'abgelaufen';
	return a.status as AngebotStatus;
}

/** Vorschlag für die Briefanrede aus den Kundendaten. */
export function anredeVorschlag(k: Pick<KundeDaten, 'anrede' | 'nachname' | 'vorname'> | null) {
	const a = (k?.anrede ?? '').trim().toLowerCase();
	if (a.startsWith('herr')) return `Sehr geehrter Herr ${k!.nachname},`;
	if (a.startsWith('frau')) return `Sehr geehrte Frau ${k!.nachname},`;
	if (k?.vorname || k?.nachname)
		return `Guten Tag ${[k.vorname, k.nachname].filter(Boolean).join(' ')},`;
	return 'Sehr geehrte Damen und Herren,';
}

function textbaustein(db: DB, firmaId: number, schluessel: 'einleitung' | 'schluss' | 'hinweise') {
	return db
		.select({ t: textbausteine.text })
		.from(textbausteine)
		.where(
			and(
				eq(textbausteine.firmaId, firmaId),
				eq(textbausteine.dokumenttyp, 'angebot'),
				eq(textbausteine.schluessel, schluessel)
			)
		)
		.get()?.t;
}

/** „Zahlbar innerhalb von 14 Tagen nach Erhalt der Rechnung.“ aus der Standard-Zahlungsbedingung. */
function zahlungshinweis(db: DB, firmaId: number) {
	const b = db
		.select()
		.from(zahlungsbedingungen)
		.where(and(eq(zahlungsbedingungen.firmaId, firmaId), eq(zahlungsbedingungen.istStandard, true)))
		.get();
	return b?.art === 'tage' && b.tage > 0
		? `Zahlbar innerhalb von ${b.tage} Tagen nach Erhalt der Rechnung.`
		: '';
}

// ------------------------------------------------------------------ Lesen

export function holeAngebot(db: DB, firmaId: number, id: number) {
	return db
		.select()
		.from(angebote)
		.where(and(eq(angebote.firmaId, firmaId), eq(angebote.id, id)))
		.get();
}

export function positionenZuAngebot(db: DB, angebotId: number): PositionDaten[] {
	return db
		.select()
		.from(angebotPositionen)
		.where(eq(angebotPositionen.angebotId, angebotId))
		.orderBy(asc(angebotPositionen.pos))
		.all()
		.map((p) => {
			const { id: _id, angebotId: _a, ...rest } = p;
			return rest;
		});
}

export function listeAngebote(db: DB, firmaId: number, heute = heuteIso()) {
	const liste = db
		.select()
		.from(angebote)
		.where(eq(angebote.firmaId, firmaId))
		.orderBy(desc(angebote.angebotsdatum), desc(angebote.id))
		.all();
	const ids = [...new Set(liste.map((a) => a.kundeId).filter((x): x is number => x !== null))];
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
	const rIds = liste.map((a) => a.rechnungId).filter((x): x is number => x !== null);
	const rNummern = new Map(
		rIds.length
			? db
					.select({ id: rechnungen.id, nummer: rechnungen.nummer })
					.from(rechnungen)
					.where(inArray(rechnungen.id, rIds))
					.all()
					.map((r) => [r.id, r.nummer])
			: []
	);
	return liste.map((a) => ({
		...a,
		anzeigeStatus: anzeigeStatus(a, heute),
		kundeName: a.kundeSnapshot
			? kundenName(a.kundeSnapshot as KundeDaten)
			: a.kundeId
				? (namen.get(a.kundeId) ?? '')
				: '',
		rechnungNummer: a.rechnungId ? (rNummern.get(a.rechnungId) ?? 'Entwurf') : null
	}));
}

/** Angebote, die zu einer Rechnung gehören (Hinweis in der Rechnungsansicht). */
export function angeboteZuRechnung(db: DB, firmaId: number, rechnungId: number) {
	return db
		.select({ id: angebote.id, nummer: angebote.nummer, datum: angebote.angebotsdatum })
		.from(angebote)
		.where(and(eq(angebote.firmaId, firmaId), eq(angebote.rechnungId, rechnungId)))
		.all();
}

// ------------------------------------------------------------------ Dokument

export function angebotDokumentEingabe(db: DB, a: Angebot): DokumentEingabe {
	const abgeschlossen = a.abgeschlossenAm !== null;
	const firma = (
		abgeschlossen ? a.firmaSnapshot : db.select().from(firmen).where(eq(firmen.id, a.firmaId)).get()
	) as FirmaDaten;
	let kunde: KundeDaten | null = null;
	if (abgeschlossen) kunde = a.kundeSnapshot as KundeDaten | null;
	else if (a.kundeId)
		kunde =
			(db.select().from(kunden).where(eq(kunden.id, a.kundeId)).get() as KundeDaten | undefined) ??
			null;
	const vorlage = (
		a.vorlageId
			? db.select().from(vorlagen).where(eq(vorlagen.id, a.vorlageId)).get()
			: aktuelleVorlage(db, a.firmaId)
	)!.konfiguration as VorlageDaten;
	const ku = abgeschlossen
		? (a.steuerstatusSnapshot as Steuerstatus | null)?.art !== 'regelbesteuert'
		: istKleinunternehmerAm(db, a.firmaId, a.angebotsdatum);
	return {
		typ: 'angebot',
		nummer: a.nummer,
		titel: a.titel,
		rechnungsdatum: a.angebotsdatum,
		leistungVon: null,
		leistungBis: null,
		faelligAm: null,
		gueltigBis: a.gueltigBis,
		anrede: a.anrede,
		zahlungsbedingungText: a.zahlungstext,
		einleitung: a.einleitung,
		schlusstext: a.schlusstext,
		infofelder: {},
		positionen: positionenZuAngebot(db, a.id),
		firma,
		kunde,
		vorlage,
		kleinunternehmer: ku
	};
}

// ------------------------------------------------------------------ Schreiben

export function erstelleAngebot(db: DB, firmaId: number, kundeId: number | null = null) {
	const heute = heuteIso();
	const kunde = kundeId
		? db
				.select()
				.from(kunden)
				.where(and(eq(kunden.firmaId, firmaId), eq(kunden.id, kundeId)))
				.get()
		: undefined;
	return db
		.insert(angebote)
		.values({
			firmaId,
			kundeId: kunde?.id ?? null,
			angebotsdatum: heute,
			gueltigBis: addiereTage(heute, STANDARD_GUELTIG_TAGE),
			anrede: kunde ? anredeVorschlag(kunde) : '',
			einleitung: textbaustein(db, firmaId, 'einleitung') ?? STANDARD_TEXTE.einleitung,
			zahlungstext:
				textbaustein(db, firmaId, 'hinweise') ??
				[STANDARD_TEXTE.hinweise, zahlungshinweis(db, firmaId)].filter(Boolean).join('\n'),
			schlusstext: textbaustein(db, firmaId, 'schluss') ?? STANDARD_TEXTE.schluss
		})
		.returning()
		.get();
}

export interface AngebotWerte {
	kundeId: number | null;
	angebotsdatum: string;
	gueltigBis: string | null;
	titel: string;
	anrede: string;
	einleitung: string;
	zahlungstext: string;
	schlusstext: string;
	positionen: PositionDaten[];
}

export function speichereAngebot(db: DB, firmaId: number, id: number, w: AngebotWerte) {
	return db.transaction((tx) => {
		const a = tx
			.select()
			.from(angebote)
			.where(and(eq(angebote.firmaId, firmaId), eq(angebote.id, id)))
			.get();
		if (!a) throw new Error('Angebot nicht gefunden');
		if (a.status !== 'entwurf')
			throw new AngebotNichtBearbeitbar(
				'Abgeschlossene Angebote können nicht mehr geändert werden – bitte kopieren.'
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
		if (w.gueltigBis && w.gueltigBis < w.angebotsdatum)
			throw new Error('„Gültig bis“ liegt vor dem Angebotsdatum.');
		const summen = rechnungsSummen(
			w.positionen,
			istKleinunternehmerAm(db, firmaId, w.angebotsdatum)
		);
		tx.update(angebote)
			.set({
				kundeId: w.kundeId,
				angebotsdatum: w.angebotsdatum,
				gueltigBis: w.gueltigBis,
				titel: w.titel || 'Angebot',
				anrede: w.anrede,
				einleitung: w.einleitung,
				zahlungstext: w.zahlungstext,
				schlusstext: w.schlusstext,
				summeNettoCent: summen.nettoCent,
				summeSteuerCent: summen.steuerCent,
				summeBruttoCent: summen.bruttoCent,
				geaendertAm: new Date()
			})
			.where(eq(angebote.id, id))
			.run();
		tx.delete(angebotPositionen).where(eq(angebotPositionen.angebotId, id)).run();
		if (w.positionen.length)
			tx.insert(angebotPositionen)
				.values(w.positionen.map((p) => ({ ...p, angebotId: id })))
				.run();
	});
}

export function loescheAngebotsentwurf(db: DB, firmaId: number, id: number) {
	const a = holeAngebot(db, firmaId, id);
	if (!a) throw new Error('Angebot nicht gefunden');
	if (a.status !== 'entwurf')
		throw new AngebotNichtBearbeitbar('Nur Entwürfe können gelöscht werden.');
	db.delete(angebote).where(eq(angebote.id, id)).run();
}

/** Nummer vergeben und Stammdaten einfrieren. */
export function schliesseAngebotAb(db: DB, firmaId: number, id: number) {
	const a = holeAngebot(db, firmaId, id);
	if (!a) throw new Error('Angebot nicht gefunden');
	if (a.status !== 'entwurf') throw new AngebotNichtBearbeitbar('Bereits abgeschlossen.');
	const eingabe = angebotDokumentEingabe(db, a);
	const pruefung = pruefeAbschluss(eingabe);
	// Für Angebote sind Bank/Steuernummer nur Schönheitsfehler – nicht blockierend wie bei Rechnungen
	if (!pruefung.ok)
		return { ok: false as const, fehler: pruefung.fehler, warnungen: pruefung.warnungen };
	const vorlage = aktuelleVorlage(db, firmaId);
	const status = steuerstatusAm(steuerstatusListe(db, firmaId), a.angebotsdatum);
	const nummer = db.transaction((tx) => {
		const nr = vergibNummer(tx, firmaId, 'angebot', a.angebotsdatum);
		tx.update(angebote)
			.set({
				nummer: nr,
				status: 'offen',
				firmaSnapshot: eingabe.firma,
				kundeSnapshot: eingabe.kunde,
				steuerstatusSnapshot: status,
				vorlageId: vorlage.id,
				abgeschlossenAm: new Date(),
				geaendertAm: new Date()
			})
			.where(eq(angebote.id, id))
			.run();
		return nr;
	});
	return { ok: true as const, nummer, warnungen: pruefung.warnungen };
}

/** Rechnungsentwurf aus dem Angebot: Kunde, Positionen und Verweis „gemäß Angebot …“. */
export function rechnungAusAngebot(db: DB, firmaId: number, nutzerId: number, id: number) {
	const a = holeAngebot(db, firmaId, id);
	if (!a) throw new Error('Angebot nicht gefunden');
	if (!a.nummer) throw new AngebotNichtBearbeitbar('Bitte das Angebot zuerst abschließen.');
	if (a.rechnungId && holeRechnung(db, firmaId, a.rechnungId)) return a.rechnungId;
	return db.transaction(() => {
		const r = erstelleEntwurf(db, firmaId, nutzerId, a.kundeId);
		speichereEntwurf(db, firmaId, r.id, {
			kundeId: a.kundeId,
			rechnungsdatum: r.rechnungsdatum,
			leistungVon: null,
			leistungBis: null,
			zahlungsbedingungId: r.zahlungsbedingungId,
			titel: r.titel,
			einleitung:
				`${r.einleitung}\nGemäß unserem Angebot Nr. ${a.nummer} vom ${formatDatum(a.angebotsdatum)}.`.trim(),
			schlusstext: r.schlusstext,
			positionen: positionenZuAngebot(db, a.id)
		});
		db.update(angebote)
			.set({
				rechnungId: r.id,
				status: 'angenommen',
				angenommenAm: a.angenommenAm ?? heuteIso(),
				geaendertAm: new Date()
			})
			.where(eq(angebote.id, id))
			.run();
		return r.id;
	});
}

/**
 * Angebot als angenommen markieren. Die Rechnung wird verknüpft: neu erstellen (Standard) oder
 * eine vorhandene Rechnung desselben Kunden auswählen.
 */
export function nimmAngebotAn(
	db: DB,
	firmaId: number,
	nutzerId: number,
	id: number,
	opts: { datum: string; rechnung: 'neu' | number }
) {
	const a = holeAngebot(db, firmaId, id);
	if (!a) throw new Error('Angebot nicht gefunden');
	if (!a.nummer) throw new AngebotNichtBearbeitbar('Bitte das Angebot zuerst abschließen.');
	if (!istIsoDatum(opts.datum)) throw new Error('Datum der Annahme ist ungültig.');
	if (opts.datum < a.angebotsdatum) throw new Error('Die Annahme liegt vor dem Angebotsdatum.');
	// Annahme und Rechnung gehören zusammen: Scheitert die Rechnung, bleibt das Angebot offen
	return db.transaction(() => {
		db.update(angebote)
			.set({
				status: 'angenommen',
				angenommenAm: opts.datum,
				abgelehntAm: null,
				geaendertAm: new Date()
			})
			.where(eq(angebote.id, id))
			.run();
		if (opts.rechnung === 'neu') return rechnungAusAngebot(db, firmaId, nutzerId, id);
		const r = holeRechnung(db, firmaId, opts.rechnung);
		if (!r) throw new Error('Rechnung nicht gefunden');
		if (r.kundeId !== a.kundeId)
			throw new Error('Die Rechnung gehört zu einem anderen Kunden als das Angebot.');
		db.update(angebote).set({ rechnungId: r.id }).where(eq(angebote.id, id)).run();
		return r.id;
	});
}

export function lehneAngebotAb(db: DB, firmaId: number, id: number, datum: string, notiz = '') {
	const a = holeAngebot(db, firmaId, id);
	if (!a) throw new Error('Angebot nicht gefunden');
	if (!a.nummer) throw new AngebotNichtBearbeitbar('Entwürfe bitte löschen statt ablehnen.');
	if (!istIsoDatum(datum)) throw new Error('Datum ist ungültig.');
	db.update(angebote)
		.set({
			status: 'abgelehnt',
			abgelehntAm: datum,
			angenommenAm: null,
			notiz: notiz.trim() || a.notiz,
			geaendertAm: new Date()
		})
		.where(eq(angebote.id, id))
		.run();
}

/** Annahme/Ablehnung zurücknehmen → wieder offen (Rechnungsverknüpfung bleibt erhalten). */
export function oeffneAngebotWieder(db: DB, firmaId: number, id: number) {
	db.update(angebote)
		.set({ status: 'offen', angenommenAm: null, abgelehntAm: null, geaendertAm: new Date() })
		.where(
			and(eq(angebote.firmaId, firmaId), eq(angebote.id, id), eq(angebote.status, 'angenommen'))
		)
		.run();
	db.update(angebote)
		.set({ status: 'offen', abgelehntAm: null, geaendertAm: new Date() })
		.where(
			and(eq(angebote.firmaId, firmaId), eq(angebote.id, id), eq(angebote.status, 'abgelehnt'))
		)
		.run();
}

export function kopiereAngebot(db: DB, firmaId: number, id: number) {
	const a = holeAngebot(db, firmaId, id);
	if (!a) throw new Error('Angebot nicht gefunden');
	const neu = erstelleAngebot(db, firmaId, a.kundeId);
	speichereAngebot(db, firmaId, neu.id, {
		kundeId: a.kundeId,
		angebotsdatum: neu.angebotsdatum,
		gueltigBis: neu.gueltigBis,
		titel: a.titel,
		anrede: a.anrede,
		einleitung: a.einleitung,
		zahlungstext: a.zahlungstext,
		schlusstext: a.schlusstext,
		positionen: positionenZuAngebot(db, a.id)
	});
	return neu.id;
}

/** Rechnungen eines Kunden zum Verknüpfen (neueste zuerst). */
export function rechnungenZumVerknuepfen(db: DB, firmaId: number, kundeId: number | null) {
	if (!kundeId) return [];
	return db
		.select({
			id: rechnungen.id,
			nummer: rechnungen.nummer,
			datum: rechnungen.rechnungsdatum,
			brutto: rechnungen.summeBruttoCent
		})
		.from(rechnungen)
		.where(
			and(
				eq(rechnungen.firmaId, firmaId),
				eq(rechnungen.kundeId, kundeId),
				eq(rechnungen.typ, 'rechnung')
			)
		)
		.orderBy(desc(rechnungen.rechnungsdatum))
		.all();
}
