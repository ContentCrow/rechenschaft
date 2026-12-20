import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import {
	anlagen,
	ausgaben,
	finanzierungen,
	firmen,
	kunden,
	rechnungen,
	steuerschaetzungen,
	wechselkurse,
	zahlungen
} from './db/schema';
import {
	berechneEuer,
	inFremdwaehrung,
	istWaehrungscode,
	vorzeichenBetrag,
	type FinanzierungsArt
} from '#lib/domain/euer.js';
import {
	afaImJahr,
	restwertEnde,
	sammelpostenWarnungen,
	type AfaMethode
} from '#lib/domain/afa.js';
import { kundenName } from '#lib/domain/kunde.js';
import { monatsWerte, type MonatsWert } from '#lib/domain/dashboard.js';
import { STANDARD_EINGABEN, type SchaetzungEingaben } from '#lib/domain/steuerschaetzung.js';
import { ZAHLUNG_IMPORT_NOTIZ } from './importRechnungen';
import { istKleinunternehmerAm } from './rechnungen';

const imJahr = (spalte: unknown, jahr: number) => sql`substr(${spalte}, 1, 4) = ${String(jahr)}`;

const anteil = (betrag: number, teil: number, ganz: number) =>
	ganz === 0 ? 0 : Math.round((betrag * teil) / ganz);

/** Alle Jahre mit Buchungen, absteigend; das laufende Jahr ist immer dabei. */
export function euerJahre(db: DB, firmaId: number, heute = new Date()): number[] {
	const jahre = new Set<number>([heute.getFullYear()]);
	const sammeln = (rows: { j: string | null }[]) =>
		rows.forEach((r) => r.j && jahre.add(Number(r.j)));
	sammeln(
		db
			.selectDistinct({ j: sql<string>`substr(${zahlungen.datum}, 1, 4)` })
			.from(zahlungen)
			.innerJoin(rechnungen, eq(rechnungen.id, zahlungen.rechnungId))
			.where(eq(rechnungen.firmaId, firmaId))
			.all()
	);
	sammeln(
		db
			.selectDistinct({ j: sql<string>`substr(${ausgaben.zahlungsdatum}, 1, 4)` })
			.from(ausgaben)
			.where(eq(ausgaben.firmaId, firmaId))
			.all()
	);
	sammeln(
		db
			.selectDistinct({ j: sql<string>`substr(${finanzierungen.datum}, 1, 4)` })
			.from(finanzierungen)
			.where(eq(finanzierungen.firmaId, firmaId))
			.all()
	);
	for (const a of db.select().from(anlagen).where(eq(anlagen.firmaId, firmaId)).all())
		jahre.add(Number(a.anschaffungsdatum.slice(0, 4)));
	return [...jahre].sort((a, b) => b - a);
}

export function berichtsWaehrung(db: DB, firmaId: number) {
	return (
		db.select({ w: firmen.euerWaehrung }).from(firmen).where(eq(firmen.id, firmaId)).get()?.w ?? ''
	);
}

export function setzeBerichtsWaehrung(db: DB, firmaId: number, waehrung: string) {
	const w = waehrung.trim().toUpperCase();
	if (w !== '' && !istWaehrungscode(w))
		throw new Error('Bitte einen dreistelligen Währungscode angeben, z. B. CHF.');
	db.update(firmen).set({ euerWaehrung: w }).where(eq(firmen.id, firmaId)).run();
}

export function kursFuer(db: DB, firmaId: number, waehrung: string, jahr: number) {
	return (
		db
			.select()
			.from(wechselkurse)
			.where(
				and(
					eq(wechselkurse.firmaId, firmaId),
					eq(wechselkurse.waehrung, waehrung),
					eq(wechselkurse.jahr, jahr)
				)
			)
			.get() ?? null
	);
}

export function setzeKurs(
	db: DB,
	firmaId: number,
	waehrung: string,
	jahr: number,
	kursE8: number,
	quelle: string
) {
	db.insert(wechselkurse)
		.values({ firmaId, waehrung, jahr, kursE8, quelle })
		.onConflictDoUpdate({
			target: [wechselkurse.firmaId, wechselkurse.waehrung, wechselkurse.jahr],
			set: { kursE8, quelle }
		})
		.run();
}

export function loescheKurs(db: DB, firmaId: number, waehrung: string, jahr: number) {
	db.delete(wechselkurse)
		.where(
			and(
				eq(wechselkurse.firmaId, firmaId),
				eq(wechselkurse.waehrung, waehrung),
				eq(wechselkurse.jahr, jahr)
			)
		)
		.run();
}

/** Alle Anlagen mit Zahlungsdatum und abziehbarer Vorsteuer – Eingabe für EÜR und Monatswerte. */
function anlagenFuerEuer(db: DB, firmaId: number) {
	return db
		.select()
		.from(anlagen)
		.where(eq(anlagen.firmaId, firmaId))
		.orderBy(asc(anlagen.anschaffungsdatum))
		.all()
		.map((a) => ({
			...a,
			methode: a.methode as AfaMethode,
			bezahltAm: a.zahlungsdatum ?? a.anschaffungsdatum,
			vorsteuerCent: a.vorsteuerAbziehbar ? a.betragBruttoCent - a.betragNettoCent : 0
		}));
}

/** Einnahmen, Ausgaben und Gewinn je Monat; Summe über das Jahr = EÜR-Jahreswerte. */
export function euerMonatsWerte(db: DB, firmaId: number, jahr: number): MonatsWert[] {
	const einnahmen = db
		.select({ datum: zahlungen.datum, betragCent: zahlungen.betragCent })
		.from(zahlungen)
		.innerJoin(rechnungen, eq(rechnungen.id, zahlungen.rechnungId))
		.where(and(eq(rechnungen.firmaId, firmaId), imJahr(zahlungen.datum, jahr)))
		.all();
	const bezahlt = db
		.select({ zahlungsdatum: ausgaben.zahlungsdatum, betragBruttoCent: ausgaben.betragBruttoCent })
		.from(ausgaben)
		.where(and(eq(ausgaben.firmaId, firmaId), imJahr(ausgaben.zahlungsdatum, jahr)))
		.all();
	return monatsWerte(jahr, {
		einnahmen,
		ausgaben: bezahlt,
		anlagen: anlagenFuerEuer(db, firmaId)
	});
}

export function euerBericht(db: DB, firmaId: number, jahr: number) {
	// Einnahmen: Zahlungseingänge des Jahres, USt anteilig aus der Rechnung
	const einnahmen = db
		.select({
			id: zahlungen.id,
			datum: zahlungen.datum,
			betragCent: zahlungen.betragCent,
			notiz: zahlungen.notiz,
			rechnungId: rechnungen.id,
			nummer: rechnungen.nummer,
			rechnungsdatum: rechnungen.rechnungsdatum,
			summeSteuerCent: rechnungen.summeSteuerCent,
			summeBruttoCent: rechnungen.summeBruttoCent,
			kunde: kunden
		})
		.from(zahlungen)
		.innerJoin(rechnungen, eq(rechnungen.id, zahlungen.rechnungId))
		.leftJoin(kunden, eq(kunden.id, rechnungen.kundeId))
		.where(and(eq(rechnungen.firmaId, firmaId), imJahr(zahlungen.datum, jahr)))
		.orderBy(asc(zahlungen.datum), asc(rechnungen.nummer))
		.all()
		.map((z) => ({
			id: z.id,
			datum: z.datum,
			betragCent: z.betragCent,
			ustCent: anteil(z.betragCent, z.summeSteuerCent, z.summeBruttoCent),
			rechnungId: z.rechnungId,
			nummer: z.nummer,
			rechnungsdatum: z.rechnungsdatum,
			summeSteuerCent: z.summeSteuerCent,
			summeBruttoCent: z.summeBruttoCent,
			kunde: z.kunde ? kundenName(z.kunde) : '',
			geschaetzt: z.notiz === ZAHLUNG_IMPORT_NOTIZ
		}));

	const bezahlteAusgaben = db
		.select()
		.from(ausgaben)
		.where(and(eq(ausgaben.firmaId, firmaId), imJahr(ausgaben.zahlungsdatum, jahr)))
		.orderBy(asc(ausgaben.zahlungsdatum), asc(ausgaben.nummer))
		.all();
	const offeneAusgaben = db
		.select()
		.from(ausgaben)
		.where(
			and(
				eq(ausgaben.firmaId, firmaId),
				isNull(ausgaben.zahlungsdatum),
				imJahr(ausgaben.belegdatum, jahr)
			)
		)
		.all();

	const anlagenEingabe = anlagenFuerEuer(db, firmaId);
	const anlagenverzeichnis = anlagenEingabe
		.map((a) => ({
			id: a.id,
			bezeichnung: a.bezeichnung,
			anschaffungsdatum: a.anschaffungsdatum,
			methode: a.methode,
			nutzungsdauerJahre: a.nutzungsdauerJahre,
			anschaffungskostenCent: a.anschaffungskostenCent,
			betragBruttoCent: a.betragBruttoCent,
			steuersatzHundertstel: a.steuersatzHundertstel,
			/** Abfluss im Berichtsjahr (Cash-Flow) und davon abziehbare Vorsteuer. */
			investitionCent: a.bezahltAm.startsWith(`${jahr}-`) ? a.anschaffungskostenCent : 0,
			vorsteuerCent: a.bezahltAm.startsWith(`${jahr}-`) ? a.vorsteuerCent : 0,
			restwertAnfangCent:
				Number(a.anschaffungsdatum.slice(0, 4)) === jahr
					? a.anschaffungskostenCent
					: restwertEnde(a, jahr - 1),
			afaCent: afaImJahr(a, jahr),
			restwertEndeCent: restwertEnde(a, jahr)
		}))
		// nur Güter, die in diesem Jahr vorhanden waren und noch einen Wert hatten
		.filter(
			(a) =>
				a.investitionCent !== 0 ||
				(Number(a.anschaffungsdatum.slice(0, 4)) <= jahr &&
					(a.afaCent !== 0 || a.restwertAnfangCent !== 0))
		);

	const finanz = db
		.select()
		.from(finanzierungen)
		.where(and(eq(finanzierungen.firmaId, firmaId), imJahr(finanzierungen.datum, jahr)))
		.orderBy(asc(finanzierungen.datum))
		.all()
		.map((f) => ({
			...f,
			art: f.art as FinanzierungsArt,
			wirkungCent: vorzeichenBetrag(f.art as FinanzierungsArt, f.betragCent)
		}));

	const ergebnis = berechneEuer({
		jahr,
		einnahmen,
		ausgaben: bezahlteAusgaben.map((a) => ({
			bruttoCent: a.betragBruttoCent,
			nettoCent: a.betragNettoCent
		})),
		anlagen: anlagenEingabe,
		finanzierungen: finanz
	});

	const waehrung = berichtsWaehrung(db, firmaId);
	const kurs = waehrung ? kursFuer(db, firmaId, waehrung, jahr) : null;
	const fremd = kurs
		? Object.fromEntries(
				Object.entries(ergebnis)
					.filter(([k]) => k !== 'jahr')
					.map(([k, v]) => [k, inFremdwaehrung(v as number, kurs.kursE8)])
			)
		: null;

	const geschaetzt = einnahmen.filter((e) => e.geschaetzt);
	const warnungen: string[] = [...(sammelpostenWarnungen(anlagenEingabe).get(jahr) ?? [])];
	if (geschaetzt.length)
		warnungen.push(
			`${geschaetzt.length} Zahlungseingänge aus dem invoiz-Import haben noch das Rechnungsdatum als vorläufiges Zahlungsdatum. Bitte prüfen – Zahlungen rund um den Jahreswechsel können ins falsche Jahr fallen.`
		);
	if (offeneAusgaben.length)
		warnungen.push(
			`${offeneAusgaben.length} Ausgaben mit Belegdatum ${jahr} haben noch kein Zahlungsdatum und zählen deshalb nicht mit.`
		);

	return {
		jahr,
		ergebnis,
		waehrung,
		kurs,
		fremd,
		einnahmen,
		ausgaben: bezahlteAusgaben,
		anlagenverzeichnis,
		finanzierungen: finanz,
		warnungen,
		kleinunternehmer: istKleinunternehmerAm(db, firmaId, `${jahr}-12-31`)
	};
}

export type EuerBericht = ReturnType<typeof euerBericht>;

// ------------------------------------------------------------------ Steuerschätzung

export function schaetzungsEingaben(db: DB, firmaId: number, jahr: number): SchaetzungEingaben {
	const z = db
		.select()
		.from(steuerschaetzungen)
		.where(and(eq(steuerschaetzungen.firmaId, firmaId), eq(steuerschaetzungen.jahr, jahr)))
		.get();
	return { ...STANDARD_EINGABEN, ...((z?.werte as Partial<SchaetzungEingaben>) ?? {}) };
}

export function speichereSchaetzungsEingaben(
	db: DB,
	firmaId: number,
	jahr: number,
	werte: SchaetzungEingaben
) {
	db.insert(steuerschaetzungen)
		.values({ firmaId, jahr, werte })
		.onConflictDoUpdate({
			target: [steuerschaetzungen.firmaId, steuerschaetzungen.jahr],
			set: { werte, geaendertAm: new Date() }
		})
		.run();
}
