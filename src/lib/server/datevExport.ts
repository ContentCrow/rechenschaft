// DATEV-Export eines Jahres: Buchungsstapel (nach Zahlungsdatum – EÜR) plus Belege als ZIP.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { anlagen, firmen, positionen } from './db/schema';
import { euerBericht } from './euer';
import {
	anlagenNummer,
	belegExport,
	belegPosten,
	fehlendeBelege,
	finanzierungsNummer
} from './belegExport';
import { istKleinunternehmerAm } from './rechnungen';
import {
	AUSGABEN_KATEGORIEN,
	alsCp1252,
	betrag,
	buchungsstapel,
	datevEinstellungen,
	datevFehlt,
	erloeseKuSchluessel,
	istKategorie,
	KONTEN,
	kontoFuer,
	type Buchung,
	type DatevEinstellungen,
	type KontoSchluessel
} from '#lib/domain/datev.js';
import { formatDatum } from '#lib/domain/datum.js';
import { bruttoJeSatz, verteile } from '#lib/domain/geld.js';

export function leseDatevEinstellungen(db: DB, firmaId: number): DatevEinstellungen {
	const f = db.select({ d: firmen.datev }).from(firmen).where(eq(firmen.id, firmaId)).get();
	return datevEinstellungen(f?.d);
}

export function speichereDatevEinstellungen(db: DB, firmaId: number, e: DatevEinstellungen) {
	db.update(firmen)
		.set({ datev: { ...e } })
		.where(eq(firmen.id, firmaId))
		.run();
}

const prozent = (satz: number) => `${String(satz / 100).replace('.', ',')} %`;
/** BU-Schlüssel für Vorsteuer; andere Sätze gibt es im Inland derzeit nicht */
const vorsteuerSchluessel = (satz: number) => (satz === 1900 ? '9' : satz === 700 ? '8' : '');

/** Steuersätze je Rechnung mit ihrem Bruttoanteil – Grundlage zum Aufteilen einer Zahlung */
function steuersaetze(db: DB, rechnungIds: number[]) {
	const je = new Map<number, { satzHundertstel: number; gesamtNettoCent: number }[]>();
	// SQLite begrenzt die Zahl der Platzhalter je Abfrage
	for (let i = 0; i < rechnungIds.length; i += 500)
		for (const p of db
			.select({
				id: positionen.rechnungId,
				satzHundertstel: positionen.steuersatzHundertstel,
				gesamtNettoCent: positionen.gesamtNettoCent
			})
			.from(positionen)
			.where(inArray(positionen.rechnungId, rechnungIds.slice(i, i + 500)))
			.all())
			je.set(p.id, [...(je.get(p.id) ?? []), p]);
	return (r: { rechnungId: number; summeSteuerCent: number; summeBruttoCent: number }) => {
		const liste = bruttoJeSatz(
			(je.get(r.rechnungId) ?? []).map((p) => ({
				steuersatzHundertstel: p.satzHundertstel,
				gesamtNettoCent: p.gesamtNettoCent
			}))
		);
		if (liste.reduce((s, x) => s + x.bruttoCent, 0) === r.summeBruttoCent) return liste;
		// Importierte Rechnungen ohne (passende) Positionen: Satz aus den Summen ableiten
		const netto = r.summeBruttoCent - r.summeSteuerCent;
		const satzHundertstel =
			[1900, 700].find((s) => Math.abs(Math.round((netto * s) / 10000) - r.summeSteuerCent) <= 2) ??
			-1;
		return [
			{
				satzHundertstel,
				nettoCent: netto,
				steuerCent: r.summeSteuerCent,
				bruttoCent: r.summeBruttoCent
			}
		];
	};
}

/** Buchungen eines Jahres (Ist-Prinzip: maßgeblich ist das Zahlungsdatum). */
export function datevBuchungen(db: DB, firmaId: number, jahr: number, e: DatevEinstellungen) {
	const b = euerBericht(db, firmaId, jahr);
	const geld = kontoFuer(e, 'geld');
	const buchungen: Buchung[] = [];
	const hinweise: string[] = [];

	// Einnahmen: Geldkonto an Erlöse
	const saetze = steuersaetze(db, [...new Set(b.einnahmen.map((z) => z.rechnungId))]);
	const aufgeteilt = new Set<string>();
	const zuordnen = new Set<string>();
	for (const z of b.einnahmen) {
		const buche = (cent: number, schluessel: KontoSchluessel, zusatz = '') => {
			if (cent === 0) return;
			buchungen.push({
				cent: Math.abs(cent),
				seite: cent >= 0 ? 'S' : 'H',
				konto: geld,
				gegenkonto: kontoFuer(e, schluessel),
				datum: z.datum,
				beleg: z.nummer ?? '',
				text: `${z.kunde || 'Zahlung'} – Rechnung ${z.nummer ?? ''}${zusatz}`,
				quelle: { typ: 'rechnung', id: z.rechnungId }
			});
		};
		if (z.summeSteuerCent === 0 && istKleinunternehmerAm(db, firmaId, z.rechnungsdatum)) {
			buche(z.betragCent, erloeseKuSchluessel(Number(z.datum.slice(0, 4))));
			continue;
		}
		const teile = saetze(z);
		const betraege = verteile(
			z.betragCent,
			teile.map((t) => t.bruttoCent)
		);
		if (teile.length > 1) aufgeteilt.add(z.nummer ?? '');
		teile.forEach((t, i) => {
			const satz = t.satzHundertstel;
			if (satz !== 1900 && satz !== 700)
				zuordnen.add(`${z.nummer ?? ''} (${satz < 0 ? 'Satz unklar' : prozent(satz)})`);
			buche(
				betraege[i],
				satz === 1900 ? 'erloese19' : satz === 700 ? 'erloese7' : 'erloeseOhne',
				teile.length > 1 ? ` (${prozent(satz)})` : ''
			);
		});
	}
	if (aufgeteilt.size)
		hinweise.push(
			`Zahlungen zu Rechnungen mit mehreren Steuersätzen sind im Verhältnis der Bruttobeträge aufgeteilt: ${[...aufgeteilt].join(', ')}.`
		);
	if (zuordnen.size)
		hinweise.push(
			`Erlöse, die weder 19 % noch 7 % Umsatzsteuer haben, stehen auf ${kontoFuer(e, 'erloeseOhne')} ohne Steuerautomatik. Bitte dem passenden Konto zuordnen (steuerfrei, Ausland, Reverse Charge …): ${[...zuordnen].join(', ')}.`
		);

	// Ausgaben: Aufwand an Geldkonto
	let ohneKategorie = 0;
	const andererSatz: string[] = [];
	for (const a of b.ausgaben) {
		if (!a.zahlungsdatum) continue;
		const kat = istKategorie(a.kategorie) ? a.kategorie : (ohneKategorie++, 'sonstige');
		const ku = istKleinunternehmerAm(db, firmaId, a.zahlungsdatum);
		const bu = ku ? '' : vorsteuerSchluessel(a.steuersatzHundertstel);
		if (!ku && !bu && a.steuersatzHundertstel !== 0)
			andererSatz.push(`${a.nummer} (${prozent(a.steuersatzHundertstel)})`);
		buchungen.push({
			cent: Math.abs(a.betragBruttoCent),
			seite: a.betragBruttoCent >= 0 ? 'S' : 'H',
			konto: kontoFuer(e, kat),
			gegenkonto: geld,
			bu,
			datum: a.zahlungsdatum,
			beleg: a.nummer,
			text: [a.empfaenger, a.beschreibung].filter(Boolean).join(' – '),
			quelle: { typ: 'ausgabe', id: a.id }
		});
	}
	if (andererSatz.length)
		hinweise.push(
			`Ausgaben mit einem Steuersatz außer 19 % und 7 % sind ohne Vorsteuerschlüssel gebucht: ${andererSatz.join(', ')}.`
		);
	if (ohneKategorie)
		hinweise.push(
			`${ohneKategorie} Ausgaben ohne Kategorie stehen auf „${AUSGABEN_KATEGORIEN.sonstige.titel}“ (${kontoFuer(e, 'sonstige')}).`
		);

	// Anlagen: Zugang an Geldkonto (Abschreibung bucht die Kanzlei in der Anlagenbuchhaltung)
	const anlagenImJahr = db
		.select()
		.from(anlagen)
		.where(
			and(
				eq(anlagen.firmaId, firmaId),
				sql`substr(coalesce(${anlagen.zahlungsdatum}, ${anlagen.anschaffungsdatum}), 1, 4) = ${String(jahr)}`
			)
		)
		.orderBy(asc(anlagen.anschaffungsdatum))
		.all();
	for (const x of anlagenImJahr) {
		const sofort = ['gwg', 'sofort', 'sammelposten'].includes(x.methode);
		buchungen.push({
			cent: x.betragBruttoCent,
			seite: 'S',
			konto: kontoFuer(e, sofort ? 'gwg' : 'anlage'),
			gegenkonto: geld,
			bu: x.vorsteuerAbziehbar ? vorsteuerSchluessel(x.steuersatzHundertstel) : '',
			datum: x.zahlungsdatum ?? x.anschaffungsdatum,
			beleg: anlagenNummer(x.id),
			text: `Anschaffung ${x.bezeichnung}`,
			quelle: { typ: 'anlage', id: x.id }
		});
	}
	const afa = b.anlagenverzeichnis.filter((a) => a.afaCent > 0);
	if (anlagenImJahr.length || afa.length)
		hinweise.push(
			'Anlagen: gebucht ist nur die Anschaffung. Die Abschreibung (AfA) ist nicht enthalten – sie gehört in die Anlagenbuchhaltung der Kanzlei. Werte laut Rechenschaft:',
			...afa.map(
				(a) =>
					`  ${a.bezeichnung} (angeschafft ${formatDatum(a.anschaffungsdatum)}): AfA ${jahr} ${betrag(a.afaCent)} €, Restwert ${betrag(a.restwertEndeCent)} €`
			)
		);

	// Finanzierungen
	for (const f of b.finanzierungen) {
		const [konto, gegen] =
			f.art === 'einlage'
				? [geld, kontoFuer(e, 'privateinlage')]
				: f.art === 'entnahme'
					? [kontoFuer(e, 'privatentnahme'), geld]
					: f.art === 'darlehen'
						? [geld, kontoFuer(e, 'darlehen')]
						: [kontoFuer(e, 'darlehen'), geld];
		buchungen.push({
			cent: f.betragCent,
			seite: 'S',
			konto,
			gegenkonto: gegen,
			datum: f.datum,
			beleg: finanzierungsNummer(f.id),
			quelle: { typ: 'finanzierung', id: f.id },
			text:
				f.beschreibung ||
				{
					einlage: 'Privateinlage',
					entnahme: 'Privatentnahme',
					darlehen: 'Darlehen',
					tilgung: 'Tilgung'
				}[f.art]
		});
	}

	buchungen.sort((x, y) => (x.datum < y.datum ? -1 : x.datum > y.datum ? 1 : 0));
	return { buchungen, hinweise, warnungen: b.warnungen };
}

/**
 * Was vor dem Herunterladen zu prüfen ist: Umfang, Summen, Hinweise zur Kontierung und fehlende
 * Belege. Dieselben Daten wie im Export, aber ohne ZIP.
 */
export function datevPruefblatt(db: DB, basis: string, firmaId: number, jahr: number) {
	const e = leseDatevEinstellungen(db, firmaId);
	const { buchungen, hinweise, warnungen } = datevBuchungen(db, firmaId, jahr, e);
	const posten = belegPosten(db, firmaId, jahr);
	const gebucht = new Set(buchungen.map((b) => `${b.quelle?.typ}:${b.quelle?.id}`));
	return {
		einstellungen: { berater: e.berater, mandant: e.mandant, skr: e.skr },
		einrichtungFehlt: datevFehlt(e),
		buchungen: buchungen.length,
		/** Vorgänge im Belegordner (ohne Finanzierungen, zu denen es oft keinen eigenen Beleg gibt) */
		vorgaenge: posten.filter((p) => p.typ !== 'finanzierung').length,
		hinweise,
		warnungen,
		fehlend: fehlendeBelege(basis, posten).map((p) => ({
			typ: p.typ,
			id: p.id,
			bereich: p.bereich,
			nr: p.nr,
			datum: p.datum,
			text: p.text,
			betragCent: p.betragCent,
			grund: p.grund,
			erzeugbar: p.erzeugbar,
			/** Im Buchungsstapel dieses Jahres enthalten (sonst nur im Verzeichnis) */
			gebucht: gebucht.has(`${p.typ}:${p.id}`)
		}))
	};
}

export function datevExport(db: DB, basis: string, firmaId: number, jahr: number, von = '') {
	const e = leseDatevEinstellungen(db, firmaId);
	const fehlt = datevFehlt(e);
	if (fehlt.length) throw new Error(`Für den DATEV-Export fehlt: ${fehlt.join(', ')}.`);
	const { buchungen, hinweise, warnungen } = datevBuchungen(db, firmaId, jahr, e);
	const csv = buchungsstapel(
		{
			berater: e.berater,
			mandant: e.mandant,
			skr: e.skr,
			jahr,
			bezeichnung: `Rechenschaft EÜR ${jahr}`,
			erzeugt: new Date(),
			von
		},
		buchungen
	);
	const genutzt = new Map<string, string>();
	const titel = (k: string) =>
		k in AUSGABEN_KATEGORIEN
			? AUSGABEN_KATEGORIEN[k as keyof typeof AUSGABEN_KATEGORIEN].titel
			: (KONTEN[k as keyof typeof KONTEN]?.titel ?? k);
	for (const k of [...Object.keys(KONTEN), ...Object.keys(AUSGABEN_KATEGORIEN)]) {
		const nr = kontoFuer(e, k);
		if (buchungen.some((b) => b.konto === nr || b.gegenkonto === nr)) genutzt.set(k, nr);
	}
	const liesmich = [
		`DATEV-Export aus Rechenschaft – Einnahmen-Überschuss-Rechnung ${jahr}`,
		'',
		`Buchungsstapel: DATEV/EXTF_Buchungsstapel_${jahr}.csv (DATEV-Format EXTF 700, Formatversion 13, Windows-1252)`,
		`Berater ${e.berater} · Mandant ${e.mandant} · SKR${e.skr} · Sachkontenlänge 4 · nicht festgeschrieben`,
		`${buchungen.length} Buchungen, Belegdatum = Zahlungsdatum (Ist-Prinzip).`,
		'Belegfeld 1 = Rechnungs- bzw. Ausgabennummer, AN… = Anlage, FI… = Finanzierung. Dieselben Nummern stehen in',
		'Verzeichnis.csv und am Anfang der Dateinamen in Ausgaben/, Rechnungen/, Anlagen/ und Finanzierungen/.',
		'Enthalten sind auch Belege aus Vorjahren, deren Zahlung in dieses Jahr fällt.',
		'',
		'Verwendete Konten (Vorschläge aus Rechenschaft – bitte mit dem Kontenrahmen der Kanzlei abgleichen):',
		...[...genutzt].map(([k, nr]) => `  ${nr}  ${titel(k)}`),
		...(hinweise.length
			? ['', 'Hinweise:', ...hinweise.map((h) => (h.startsWith('  ') ? h : `- ${h}`))]
			: []),
		...(warnungen.length ? ['', 'Aus der EÜR:', ...warnungen.map((w) => `- ${w}`)] : [])
	].join('\r\n');
	const ordner = `Belege_${jahr}`;
	const jetzt = new Date();
	const r = belegExport(db, basis, firmaId, jahr, [
		{
			name: `${ordner}/DATEV/EXTF_Buchungsstapel_${jahr}.csv`,
			inhalt: Buffer.from(alsCp1252(csv)),
			datum: jetzt
		},
		{
			name: `${ordner}/DATEV/LIESMICH.txt`,
			inhalt: Buffer.from(alsCp1252(`${liesmich}\r\n`)),
			datum: jetzt
		}
	]);
	return { zip: r.zip, buchungen: buchungen.length, hinweise, fehlend: r.fehlend };
}
