/**
 * Teilimport aus der Importvorlage (siehe teilimportSchema.ts): ergänzt eine bestehende Instanz.
 * Vorhandenes (gleiche Nummer) wird übersprungen; alles in einer Transaktion.
 */
import { posix } from 'node:path';
import { leseImportDatei } from './importDatei';
import { and, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import {
	anlagen,
	artikel,
	ausgaben,
	einheiten,
	finanzierungen,
	kunden,
	positionen,
	rechnungen,
	zahlungen
} from './db/schema';
import { leseCsv, schreibeCsv } from './csv';
import { erzeugeZip } from './zip';
import { leseZip } from './zipLesen';
import { belegMime, speichereBelege, type BelegEingang } from './belege';
import { speichereDatei } from './dateien';
import { vergibNummer, zieheZaehlerNach } from './nummern';
import { protokolliere } from './aktivitaeten';
import { abschreibungsbasis } from './anlagen';
import { ZAHLUNG_IMPORT_NOTIZ } from './importRechnungen';
import { anleitung, TEILIMPORT } from './teilimportSchema';
import { validiereKunde, kundenName } from '#lib/domain/kunde.js';
import { validiereArtikel } from '#lib/domain/artikel.js';
import { validiereAusgabe } from '#lib/domain/ausgabe.js';
import { validiereAnlage } from '#lib/domain/afa.js';
import { validiereFinanzierung, FINANZIERUNGSARTEN } from '#lib/domain/euer.js';
import {
	parseBetragCent,
	parseMengeZt,
	parseProzentHs,
	positionGesamtCent
} from '#lib/domain/geld.js';
import { istIsoDatum, parseDatum } from '#lib/domain/datum.js';

// ------------------------------------------------------------------ Vorlage

export function importVorlage(): Buffer {
	const jetzt = new Date();
	const t = (s: string) => Buffer.from(s, 'utf8');
	return erzeugeZip([
		{ name: 'ANLEITUNG.md', inhalt: t(anleitung()), datum: jetzt },
		...TEILIMPORT.map((x) => ({
			name: `${x.name}.csv`,
			inhalt: t(
				schreibeCsv(
					x.spalten.map((s) => s.name),
					[]
				)
			),
			datum: jetzt
		})),
		...TEILIMPORT.map((x) => ({
			name: `beispiele/${x.name}.csv`,
			inhalt: t(
				schreibeCsv(
					x.spalten.map((s) => s.name),
					x.beispiele
				)
			),
			datum: jetzt
		}))
	]);
}

// ------------------------------------------------------------------ Lesen

type Zeile = Record<string, string>;
interface Paket {
	tabellen: Map<string, { zeile: number; w: Zeile }[]>;
	dateien: Map<string, () => Buffer>;
	allgemein: string[];
}

function lesePaket(zipPfad: string): Paket {
	const eintraege = leseZip(leseImportDatei(zipPfad)).filter(
		(e) => !/(^|\/)beispiele\//.test(e.name) && !/(^|\/)__MACOSX\//.test(e.name)
	);
	const namen = new Set(TEILIMPORT.map((t) => `${t.name}.csv`));
	const csvs = eintraege.filter((e) => namen.has(posix.basename(e.name)));
	if (!csvs.length)
		throw new Error('Keine CSV-Datei der Importvorlage gefunden (z. B. kunden.csv, ausgaben.csv).');
	// Wurzel = Ordner der am wenigsten tief liegenden CSV (ZIP darf einen Oberordner haben)
	const wurzel = posix.dirname(
		csvs.sort((a, b) => a.name.split('/').length - b.name.split('/').length)[0].name
	);
	const prefix = wurzel === '.' ? '' : `${wurzel}/`;
	const tabellen = new Map<string, { zeile: number; w: Zeile }[]>();
	const dateien = new Map<string, () => Buffer>();
	const allgemein: string[] = [];
	for (const e of eintraege) {
		if (!e.name.startsWith(prefix)) continue;
		const rel = e.name.slice(prefix.length);
		const def = TEILIMPORT.find((t) => rel === `${t.name}.csv`);
		if (def) {
			const { kopf, zeilen } = leseCsv(e.inhalt().toString('utf8'));
			const bekannt = def.spalten.map((s) => s.name);
			const fremd = kopf.filter((k) => k && !bekannt.includes(k));
			if (fremd.length) allgemein.push(`${rel}: unbekannte Spalten ignoriert: ${fremd.join(', ')}`);
			tabellen.set(
				def.name,
				zeilen
					.map((z, i) => ({
						zeile: i + 2,
						w: Object.fromEntries(kopf.map((k, j) => [k, (z[j] ?? '').trim()]))
					}))
					.filter((z) => Object.values(z.w).some((v) => v !== ''))
			);
		} else if (/\.(pdf|jpe?g|png|xml)$/i.test(rel)) dateien.set(rel, e.inhalt);
	}
	return { tabellen, dateien, allgemein };
}

const betrag = (s: string) => parseBetragCent(s);
const datum = (s: string) => (istIsoDatum(s) ? s : parseDatum(s));
const optDatum = (s: string | undefined) => (s ? datum(s) : null);
const isoAlsForm = (s: string) => (s ? datum(s) : '');

/** Belegdateien: Spalte „belege“ oder Ordner/Dateiname-Konvention. */
function belegeFinden(p: Paket, spalte: string | undefined, ordner?: string, nummer?: string) {
	const gefunden: string[] = [];
	const fehler: string[] = [];
	for (const roh of (spalte ?? '')
		.split('|')
		.map((s) => s.trim())
		.filter(Boolean)) {
		const pfad = roh.replace(/^\.?\//, '').replace(/\\/g, '/');
		if (p.dateien.has(pfad)) gefunden.push(pfad);
		else {
			const passend = [...p.dateien.keys()].filter(
				(k) => posix.basename(k) === posix.basename(pfad)
			);
			if (passend.length === 1) gefunden.push(passend[0]);
			else fehler.push(`Beleg „${roh}“ nicht im ZIP gefunden`);
		}
	}
	if (!spalte && ordner && nummer) {
		const nr = nummer.toLowerCase();
		const numerisch = /^\d+$/.test(nummer) ? Number(nummer) : null;
		for (const k of p.dateien.keys()) {
			if (!k.startsWith(`${ordner}/`)) continue;
			const name = posix.basename(k).toLowerCase();
			const stamm = name.split(/[_.]/)[0];
			if (
				name.startsWith(`${nr}_`) ||
				name.startsWith(`${nr}.`) ||
				(numerisch !== null && /^\d+$/.test(stamm) && Number(stamm) === numerisch)
			)
				gefunden.push(k);
		}
	}
	return { gefunden, fehler };
}

export interface TeilEintrag {
	zeile: number;
	text: string;
	aktion: 'neu' | 'vorhanden' | 'fehler';
	fehler: string[];
	hinweise: string[];
	belege: string[];
}

export function analysiereTeilImport(db: DB, firmaId: number, zipPfad: string) {
	let p: Paket;
	try {
		p = lesePaket(zipPfad);
	} catch (e) {
		return { allgemein: [(e as Error).message], tabellen: [], ungenutzt: [], ok: false };
	}
	const verwendet = new Set<string>();
	const tabelle = (name: string) => p.tabellen.get(name) ?? [];
	const ergebnis: { name: string; eintraege: TeilEintrag[] }[] = [];
	const eintrag = (zeile: number, text: string): TeilEintrag => ({
		zeile,
		text,
		aktion: 'neu',
		fehler: [],
		hinweise: [],
		belege: []
	});
	const pruefe = (e: TeilEintrag, f: () => void) => {
		try {
			f();
		} catch (x) {
			e.fehler.push((x as Error).message);
		}
	};
	const abschliessen = (e: TeilEintrag) => {
		if (e.fehler.length) e.aktion = 'fehler';
		return e;
	};
	const existiert = (
		t: typeof kunden | typeof artikel | typeof rechnungen | typeof ausgaben,
		nummer: string
	) =>
		Boolean(
			db
				.select({ id: t.id })
				.from(t)
				.where(and(eq(t.firmaId, firmaId), eq(t.nummer, nummer)))
				.get()
		);

	// Kunden
	const kundenNeu = new Set<string>();
	ergebnis.push({
		name: 'kunden',
		eintraege: tabelle('kunden').map(({ zeile, w }) => {
			const r = validiereKunde({ ...w, ustIdnr: w.ust_idnr });
			const e = eintrag(zeile, `${w.nummer} ${kundenName(r.werte)}`);
			e.fehler.push(...Object.values(r.fehler).filter((x): x is string => Boolean(x)));
			if (r.ok && existiert(kunden, r.werte.nummer)) e.aktion = 'vorhanden';
			else if (kundenNeu.has(r.werte.nummer)) e.fehler.push('Kundennummer doppelt in der Datei');
			kundenNeu.add(r.werte.nummer);
			return abschliessen(e);
		})
	});
	const artikelNeu = new Set<string>();
	const einheitenListe = db.select().from(einheiten).where(eq(einheiten.firmaId, firmaId)).all();
	const einheitId = (name: string) =>
		einheitenListe.find((x) => x.name.toLowerCase() === name.toLowerCase())?.id ?? null;
	ergebnis.push({
		name: 'artikel',
		eintraege: tabelle('artikel').map(({ zeile, w }) => {
			const e = eintrag(zeile, `${w.nummer} ${w.bezeichnung}`);
			const r = validiereArtikel({ ...w, preis: w.preis_netto, steuersatz: w.steuersatz || '19' });
			e.fehler.push(...Object.values(r.fehler));
			if (w.einheit && !einheitId(w.einheit))
				e.hinweise.push(`Einheit „${w.einheit}“ unbekannt – ohne Einheit importiert`);
			if (r.ok && existiert(artikel, r.werte.nummer)) e.aktion = 'vorhanden';
			else if (artikelNeu.has(r.werte.nummer)) e.fehler.push('Artikelnummer doppelt in der Datei');
			artikelNeu.add(r.werte.nummer);
			return abschliessen(e);
		})
	});

	// Rechnungen
	const rechnungNeu = new Set<string>();
	const rechnungDatei = new Set(tabelle('rechnungen').map((x) => x.w.nummer));
	ergebnis.push({
		name: 'rechnungen',
		eintraege: tabelle('rechnungen').map(({ zeile, w }) => {
			const e = eintrag(zeile, `${w.nummer} · ${w.kundennummer}`);
			if (!w.nummer) e.fehler.push('Rechnungsnummer fehlt');
			if (w.typ && w.typ !== 'rechnung' && w.typ !== 'storno')
				e.fehler.push('typ muss „rechnung“ oder „storno“ sein');
			if (w.status && !['offen', 'bezahlt', 'storniert'].includes(w.status))
				e.fehler.push('status muss offen, bezahlt oder storniert sein');
			if (!w.kundennummer) e.fehler.push('kundennummer fehlt');
			else if (!kundenNeu.has(w.kundennummer) && !existiert(kunden, w.kundennummer))
				e.fehler.push(`Kunde ${w.kundennummer} nicht gefunden`);
			pruefe(e, () => void datum(w.rechnungsdatum));
			pruefe(e, () => {
				optDatum(w.leistung_von);
				optDatum(w.leistung_bis);
				optDatum(w.faellig_am);
			});
			pruefe(e, () => {
				const b = betrag(w.betrag_brutto);
				if (w.typ === 'storno' ? b > 0 : b < 0)
					e.hinweise.push('Vorzeichen ungewöhnlich (Storno negativ, Rechnung positiv)');
				if (w.betrag_netto) betrag(w.betrag_netto);
			});
			if (
				w.typ === 'storno' &&
				w.storno_zu &&
				!rechnungDatei.has(w.storno_zu) &&
				!existiert(rechnungen, w.storno_zu)
			)
				e.hinweise.push(`Stornierte Rechnung ${w.storno_zu} nicht gefunden – ohne Verknüpfung`);
			if (w.nummer && existiert(rechnungen, w.nummer)) e.aktion = 'vorhanden';
			else if (rechnungNeu.has(w.nummer)) e.fehler.push('Rechnungsnummer doppelt in der Datei');
			rechnungNeu.add(w.nummer);
			const b = belegeFinden(p, w.belege, 'rechnungen', w.nummer);
			e.belege = b.gefunden;
			e.fehler.push(...b.fehler);
			b.gefunden.forEach((x) => verwendet.add(x));
			return abschliessen(e);
		})
	});
	const zuNeuerRechnung = (e: TeilEintrag, nr: string) => {
		const r = ergebnis.find((x) => x.name === 'rechnungen')!.eintraege;
		const idx = tabelle('rechnungen').findIndex((x) => x.w.nummer === nr);
		if (idx < 0) e.fehler.push(`Rechnung ${nr} nicht in rechnungen.csv`);
		else if (r[idx].aktion !== 'neu') e.aktion = 'vorhanden';
	};
	ergebnis.push({
		name: 'positionen',
		eintraege: tabelle('positionen').map(({ zeile, w }) => {
			const e = eintrag(zeile, `${w.rechnungsnummer}: ${w.bezeichnung}`);
			if (!w.bezeichnung) e.fehler.push('bezeichnung fehlt');
			pruefe(e, () => {
				betrag(w.einzelpreis_netto);
				if (w.menge) parseMengeZt(w.menge);
				if (w.steuersatz) parseProzentHs(w.steuersatz);
				if (w.rabatt) parseProzentHs(w.rabatt);
			});
			zuNeuerRechnung(e, w.rechnungsnummer);
			return abschliessen(e);
		})
	});
	ergebnis.push({
		name: 'zahlungen',
		eintraege: tabelle('zahlungen').map(({ zeile, w }) => {
			const e = eintrag(zeile, `${w.rechnungsnummer}: ${w.datum} ${w.betrag}`);
			pruefe(e, () => void datum(w.datum));
			pruefe(e, () => {
				if (betrag(w.betrag) === 0) e.fehler.push('Betrag ist 0');
			});
			zuNeuerRechnung(e, w.rechnungsnummer);
			return abschliessen(e);
		})
	});

	// Ausgaben, Anlagen, Finanzierungen
	const ausgabeNr = new Set<string>();
	ergebnis.push({
		name: 'ausgaben',
		eintraege: tabelle('ausgaben').map(({ zeile, w }) => {
			const e = eintrag(zeile, `${w.nummer || '(neu)'} ${w.empfaenger} ${w.beschreibung}`.trim());
			let bd = '';
			let zd = '';
			pruefe(e, () => void (bd = isoAlsForm(w.belegdatum)));
			pruefe(e, () => void (zd = isoAlsForm(w.zahlungsdatum)));
			const r = validiereAusgabe({
				nummer: w.nummer || 'neu',
				empfaenger: w.empfaenger,
				beschreibung: w.beschreibung,
				belegdatum: bd,
				bezahlt: zd ? 'on' : undefined,
				zahlungsdatum: zd,
				brutto: w.betrag_brutto,
				steuersatz: w.steuersatz || '0'
			});
			if (!e.fehler.length) e.fehler.push(...Object.values(r.fehler));
			if (w.nummer && existiert(ausgaben, w.nummer)) e.aktion = 'vorhanden';
			else if (!w.nummer && r.werte.belegdatum && r.werte.betragBruttoCent) {
				// ohne Beleg-Nr.: Duplikat an Empfänger, Belegdatum und Betrag erkennen
				const dup = db
					.select({ id: ausgaben.id })
					.from(ausgaben)
					.where(
						and(
							eq(ausgaben.firmaId, firmaId),
							eq(ausgaben.empfaenger, r.werte.empfaenger),
							eq(ausgaben.belegdatum, r.werte.belegdatum),
							eq(ausgaben.betragBruttoCent, r.werte.betragBruttoCent)
						)
					)
					.get();
				if (dup) e.aktion = 'vorhanden';
			} else if (w.nummer && ausgabeNr.has(w.nummer))
				e.fehler.push('Beleg-Nr. doppelt in der Datei');
			if (w.nummer) ausgabeNr.add(w.nummer);
			const b = belegeFinden(p, w.belege, 'belege/ausgaben', w.nummer);
			e.belege = b.gefunden;
			e.fehler.push(...b.fehler);
			b.gefunden.forEach((x) => verwendet.add(x));
			return abschliessen(e);
		})
	});
	ergebnis.push({
		name: 'anlagen',
		eintraege: tabelle('anlagen').map(({ zeile, w }) => {
			const e = eintrag(zeile, `${w.anschaffungsdatum} ${w.bezeichnung}`);
			let ad = '';
			let zd = '';
			pruefe(e, () => void (ad = isoAlsForm(w.anschaffungsdatum)));
			pruefe(e, () => void (zd = isoAlsForm(w.zahlungsdatum)));
			const r = validiereAnlage({
				...w,
				anschaffungsdatum: ad,
				zahlungsdatum: zd,
				brutto: w.betrag_brutto
			});
			if (!e.fehler.length) e.fehler.push(...Object.values(r.fehler));
			if (r.ok) {
				const dup = db
					.select({ id: anlagen.id })
					.from(anlagen)
					.where(
						and(
							eq(anlagen.firmaId, firmaId),
							eq(anlagen.bezeichnung, r.werte.bezeichnung),
							eq(anlagen.anschaffungsdatum, r.werte.anschaffungsdatum),
							eq(anlagen.betragBruttoCent, r.werte.betragBruttoCent)
						)
					)
					.get();
				if (dup) e.aktion = 'vorhanden';
			}
			const b = belegeFinden(p, w.belege);
			e.belege = b.gefunden;
			e.fehler.push(...b.fehler);
			b.gefunden.forEach((x) => verwendet.add(x));
			return abschliessen(e);
		})
	});
	ergebnis.push({
		name: 'finanzierungen',
		eintraege: tabelle('finanzierungen').map(({ zeile, w }) => {
			const e = eintrag(zeile, `${w.datum} ${w.art} ${w.betrag}`);
			let d = '';
			pruefe(e, () => void (d = isoAlsForm(w.datum)));
			const r = validiereFinanzierung({ ...w, datum: d });
			if (!e.fehler.length) e.fehler.push(...Object.values(r.fehler));
			if (r.ok) {
				const dup = db
					.select({ id: finanzierungen.id })
					.from(finanzierungen)
					.where(
						and(
							eq(finanzierungen.firmaId, firmaId),
							eq(finanzierungen.datum, r.werte.datum),
							eq(finanzierungen.art, r.werte.art),
							eq(finanzierungen.betragCent, r.werte.betragCent)
						)
					)
					.get();
				if (dup) e.aktion = 'vorhanden';
			}
			const b = belegeFinden(p, w.belege);
			e.belege = b.gefunden;
			e.fehler.push(...b.fehler);
			b.gefunden.forEach((x) => verwendet.add(x));
			return abschliessen(e);
		})
	});

	const ungenutzt = [...p.dateien.keys()].filter((k) => !verwendet.has(k));
	const fehlerGesamt = ergebnis.reduce(
		(s, t) => s + t.eintraege.filter((e) => e.aktion === 'fehler').length,
		0
	);
	return {
		allgemein: p.allgemein,
		tabellen: ergebnis.filter((t) => t.eintraege.length),
		ungenutzt,
		ok: fehlerGesamt === 0
	};
}

export type TeilImportAnalyse = ReturnType<typeof analysiereTeilImport>;

// ------------------------------------------------------------------ Import

export function importiereTeil(
	db: DB,
	firmaId: number,
	basis: string,
	zipPfad: string,
	nutzerId: number
) {
	const a = analysiereTeilImport(db, firmaId, zipPfad);
	if (!a.ok) throw new Error('Die Vorschau enthält Fehler – bitte zuerst die Dateien korrigieren.');
	const p = lesePaket(zipPfad);
	const neu = (name: string) => {
		const t = a.tabellen.find((x) => x.name === name);
		const zeilen = p.tabellen.get(name) ?? [];
		return zeilen
			.map((z, i) => ({ ...z, e: t?.eintraege[i] }))
			.filter((z) => z.e?.aktion === 'neu');
	};
	const belege = (pfade: string[]): BelegEingang[] =>
		pfade.map((x) => ({ name: posix.basename(x), inhalt: p.dateien.get(x)!() }));
	const ergebnis: Record<string, number> = {};
	const zaehle = (n: string) => (ergebnis[n] = (ergebnis[n] ?? 0) + 1);
	db.transaction((tx) => {
		const protokoll = (
			bezugTyp: 'kunde' | 'artikel' | 'rechnung' | 'ausgabe' | 'anlage' | 'finanzierung',
			bezugId: number
		) =>
			protokolliere(tx, {
				firmaId,
				bezugTyp,
				bezugId,
				text: 'Aus Importvorlage übernommen',
				nutzerId
			});
		const kundeIds = new Map<string, number>();
		const kundeId = (nr: string) =>
			kundeIds.get(nr) ??
			tx
				.select({ id: kunden.id })
				.from(kunden)
				.where(and(eq(kunden.firmaId, firmaId), eq(kunden.nummer, nr)))
				.get()?.id ??
			null;

		for (const { w } of neu('kunden')) {
			const r = validiereKunde({ ...w, ustIdnr: w.ust_idnr });
			const k = tx
				.insert(kunden)
				.values({ ...r.werte, firmaId })
				.returning()
				.get();
			kundeIds.set(k.nummer, k.id);
			zieheZaehlerNach(tx, firmaId, 'kunde', k.nummer);
			protokoll('kunde', k.id);
			zaehle('kunden');
		}
		const einheitenListe = tx.select().from(einheiten).where(eq(einheiten.firmaId, firmaId)).all();
		for (const { w } of neu('artikel')) {
			const r = validiereArtikel({ ...w, preis: w.preis_netto, steuersatz: w.steuersatz || '19' });
			const eid =
				einheitenListe.find((x) => x.name.toLowerCase() === (w.einheit ?? '').toLowerCase())?.id ??
				null;
			const x = tx
				.insert(artikel)
				.values({ ...r.werte, einheitId: eid, firmaId })
				.returning()
				.get();
			zieheZaehlerNach(tx, firmaId, 'artikel', x.nummer);
			protokoll('artikel', x.id);
			zaehle('artikel');
		}

		// Rechnungen
		const rechnungIds = new Map<string, number>();
		const posListe = p.tabellen.get('positionen') ?? [];
		const zahlListe = p.tabellen.get('zahlungen') ?? [];
		for (const { w, e } of neu('rechnungen')) {
			const storno = w.typ === 'storno';
			const brutto = betrag(w.betrag_brutto);
			const netto = w.betrag_netto ? betrag(w.betrag_netto) : brutto;
			const kid = kundeId(w.kundennummer);
			const k = kid ? tx.select().from(kunden).where(eq(kunden.id, kid)).get() : undefined;
			const eigeneZahlungen = zahlListe.filter((z) => z.w.rechnungsnummer === w.nummer);
			const gezahlt = eigeneZahlungen.reduce((s, z) => s + betrag(z.w.betrag), 0);
			const status: 'offen' | 'bezahlt' | 'storniert' = storno
				? 'storniert'
				: (w.status as 'offen' | 'bezahlt' | 'storniert') ||
					(gezahlt >= brutto && brutto >= 0 ? 'bezahlt' : 'offen');
			const stornoZu =
				storno && w.storno_zu
					? (rechnungIds.get(w.storno_zu) ??
						tx
							.select({ id: rechnungen.id })
							.from(rechnungen)
							.where(and(eq(rechnungen.firmaId, firmaId), eq(rechnungen.nummer, w.storno_zu)))
							.get()?.id ??
						null)
					: null;
			const r = tx
				.insert(rechnungen)
				.values({
					firmaId,
					typ: storno ? 'storno' : 'rechnung',
					status,
					nummer: w.nummer,
					kundeId: kid,
					rechnungsdatum: datum(w.rechnungsdatum),
					leistungVon: optDatum(w.leistung_von),
					leistungBis: optDatum(w.leistung_bis),
					faelligAm: optDatum(w.faellig_am),
					titel: w.titel || (storno ? 'Stornorechnung' : 'Rechnung'),
					summeNettoCent: netto,
					summeSteuerCent: brutto - netto,
					summeBruttoCent: brutto,
					kundeSnapshot: k
						? {
								nummer: k.nummer,
								typ: k.typ,
								firmenname: k.firmenname,
								namenszusatz: k.namenszusatz,
								anrede: k.anrede,
								titel: k.titel,
								vorname: k.vorname,
								nachname: k.nachname,
								strasse: k.strasse,
								plz: k.plz,
								ort: k.ort,
								land: k.land
							}
						: null,
					abgeschlossenAm: new Date(),
					quelle: 'import',
					stornoZuId: stornoZu
				})
				.returning()
				.get();
			rechnungIds.set(w.nummer, r.id);
			if (stornoZu)
				tx.update(rechnungen).set({ status: 'storniert' }).where(eq(rechnungen.id, stornoZu)).run();
			posListe
				.filter((x) => x.w.rechnungsnummer === w.nummer)
				.forEach((x, i) => {
					const menge = x.w.menge ? parseMengeZt(x.w.menge) : 10000;
					const preis = betrag(x.w.einzelpreis_netto);
					const rabatt = x.w.rabatt ? parseProzentHs(x.w.rabatt) : 0;
					const satz = x.w.steuersatz ? parseProzentHs(x.w.steuersatz) : 0;
					tx.insert(positionen)
						.values({
							rechnungId: r.id,
							pos: i + 1,
							bezeichnung: x.w.bezeichnung,
							beschreibung: x.w.beschreibung ?? '',
							mengeZehntausendstel: menge,
							einheitName: x.w.einheit ?? '',
							einzelpreisCent: preis,
							rabattHundertstel: rabatt,
							steuersatzHundertstel: satz,
							steuerkategorie: satz ? 'S' : 'E',
							gesamtNettoCent: positionGesamtCent(menge, preis, rabatt)
						})
						.run();
					zaehle('positionen');
				});
			for (const z of eigeneZahlungen) {
				tx.insert(zahlungen)
					.values({
						rechnungId: r.id,
						datum: datum(z.w.datum),
						betragCent: betrag(z.w.betrag),
						notiz: z.w.notiz ?? ''
					})
					.run();
				zaehle('zahlungen');
			}
			if (!eigeneZahlungen.length && status === 'bezahlt' && brutto !== 0)
				tx.insert(zahlungen)
					.values({
						rechnungId: r.id,
						datum: datum(w.rechnungsdatum),
						betragCent: brutto,
						notiz: ZAHLUNG_IMPORT_NOTIZ
					})
					.run();
			let erstesPdf = true;
			let erstesXml = true;
			for (const pfad of e?.belege ?? []) {
				const inhalt = p.dateien.get(pfad)!();
				const mime = belegMime(inhalt);
				// PDF = Original der Rechnung; XML = E-Rechnung (XRechnung), unverändert archiviert
				if (mime !== 'application/pdf' && mime !== 'application/xml') continue;
				const xml = mime === 'application/xml';
				const d = speichereDatei(tx, basis, {
					firmaId,
					besitzerTyp: 'rechnung',
					besitzerId: r.id,
					art: xml ? 'erechnung_xml' : storno ? 'storno_pdf' : 'original_pdf',
					inhalt,
					name: posix.basename(pfad),
					mime
				});
				if (xml && erstesXml) {
					erstesXml = false;
					tx.update(rechnungen)
						.set({ xmlDateiId: d.id, eRechnung: true })
						.where(eq(rechnungen.id, r.id))
						.run();
				} else if (!xml && erstesPdf) {
					erstesPdf = false;
					tx.update(rechnungen)
						.set({ originalPdfDateiId: d.id })
						.where(eq(rechnungen.id, r.id))
						.run();
				}
			}
			zieheZaehlerNach(tx, firmaId, 'rechnung', w.nummer);
			protokoll('rechnung', r.id);
			zaehle('rechnungen');
		}

		for (const { w, e } of neu('ausgaben')) {
			const bd = datum(w.belegdatum);
			const nummer = w.nummer || vergibNummer(tx, firmaId, 'ausgabe', bd);
			const r = validiereAusgabe({
				nummer,
				empfaenger: w.empfaenger,
				beschreibung: w.beschreibung,
				belegdatum: bd,
				bezahlt: w.zahlungsdatum ? 'on' : undefined,
				zahlungsdatum: w.zahlungsdatum ? datum(w.zahlungsdatum) : '',
				brutto: w.betrag_brutto,
				steuersatz: w.steuersatz || '0'
			});
			const x = tx
				.insert(ausgaben)
				.values({ ...r.werte, firmaId, quelle: 'import' })
				.returning()
				.get();
			zieheZaehlerNach(tx, firmaId, 'ausgabe', nummer);
			speichereBelege(
				tx,
				basis,
				firmaId,
				'ausgabe',
				x.id,
				belege(e!.belege),
				[x.nummer, x.empfaenger, x.belegdatum].join('_')
			);
			protokoll('ausgabe', x.id);
			zaehle('ausgaben');
		}
		for (const { w, e } of neu('anlagen')) {
			const r = validiereAnlage({
				...w,
				anschaffungsdatum: datum(w.anschaffungsdatum),
				zahlungsdatum: w.zahlungsdatum ? datum(w.zahlungsdatum) : '',
				brutto: w.betrag_brutto
			});
			const x = tx
				.insert(anlagen)
				.values({ ...r.werte, ...abschreibungsbasis(db, firmaId, r.werte), firmaId })
				.returning()
				.get();
			speichereBelege(
				tx,
				basis,
				firmaId,
				'anlage',
				x.id,
				belege(e!.belege),
				`${x.anschaffungsdatum}_${x.bezeichnung}`
			);
			protokoll('anlage', x.id);
			zaehle('anlagen');
		}
		for (const { w, e } of neu('finanzierungen')) {
			const r = validiereFinanzierung({ ...w, datum: datum(w.datum) });
			const x = tx
				.insert(finanzierungen)
				.values({ ...r.werte, firmaId, quelle: 'import' })
				.returning()
				.get();
			speichereBelege(
				tx,
				basis,
				firmaId,
				'finanzierung',
				x.id,
				belege(e!.belege),
				`${x.datum}_${FINANZIERUNGSARTEN[x.art].titel}`
			);
			protokoll('finanzierung', x.id);
			zaehle('finanzierungen');
		}
	});
	return ergebnis;
}
