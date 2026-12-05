// DATEV-Export eines Jahres: Buchungsstapel (nach Zahlungsdatum – EÜR) plus Belege als ZIP.
import { and, asc, eq, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { anlagen, firmen } from './db/schema';
import { euerBericht } from './euer';
import { belegExport } from './belegExport';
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
	type DatevEinstellungen
} from '#lib/domain/datev.js';
import { formatDatum } from '#lib/domain/datum.js';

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

/** Buchungen eines Jahres (Ist-Prinzip: maßgeblich ist das Zahlungsdatum). */
export function datevBuchungen(db: DB, firmaId: number, jahr: number, e: DatevEinstellungen) {
	const b = euerBericht(db, firmaId, jahr);
	const geld = kontoFuer(e, 'geld');
	const buchungen: Buchung[] = [];
	const hinweise: string[] = [];

	// Einnahmen: Geldkonto an Erlöse
	let mitUst = 0;
	for (const z of b.einnahmen) {
		const erloes =
			z.ustCent === 0
				? kontoFuer(e, erloeseKuSchluessel(Number(z.datum.slice(0, 4))))
				: (mitUst++, kontoFuer(e, 'erloese19'));
		buchungen.push({
			cent: Math.abs(z.betragCent),
			seite: z.betragCent >= 0 ? 'S' : 'H',
			konto: geld,
			gegenkonto: erloes,
			datum: z.datum,
			beleg: z.nummer ?? '',
			text: `${z.kunde || 'Zahlung'} – Rechnung ${z.nummer ?? ''}`
		});
	}
	if (mitUst)
		hinweise.push(
			`${mitUst} Zahlungseingänge zu Rechnungen mit Umsatzsteuer stehen pauschal auf dem Konto „Erlöse 19 % USt“ (Automatikkonto). Rechnungen mit 7 % oder gemischten Steuersätzen bitte prüfen.`
		);

	// Ausgaben: Aufwand an Geldkonto
	let ohneKategorie = 0;
	for (const a of b.ausgaben) {
		if (!a.zahlungsdatum) continue;
		const kat = istKategorie(a.kategorie) ? a.kategorie : (ohneKategorie++, 'sonstige');
		const ku = istKleinunternehmerAm(db, firmaId, a.zahlungsdatum);
		const bu = ku
			? ''
			: a.steuersatzHundertstel === 1900
				? '9'
				: a.steuersatzHundertstel === 700
					? '8'
					: '';
		buchungen.push({
			cent: Math.abs(a.betragBruttoCent),
			seite: a.betragBruttoCent >= 0 ? 'S' : 'H',
			konto: kontoFuer(e, kat),
			gegenkonto: geld,
			bu,
			datum: a.zahlungsdatum,
			beleg: a.nummer,
			text: [a.empfaenger, a.beschreibung].filter(Boolean).join(' – ')
		});
	}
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
			datum: x.zahlungsdatum ?? x.anschaffungsdatum,
			beleg: `AN${x.id}`,
			text: `Anschaffung ${x.bezeichnung}`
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
			beleg: `FI${f.id}`,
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
		'Belegfeld 1 = Rechnungs- bzw. Ausgabennummer; die Belege liegen in den Ordnern Ausgaben/Rechnungen/Anlagen.',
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
	return { zip: r.zip, buchungen: buchungen.length, hinweise };
}
