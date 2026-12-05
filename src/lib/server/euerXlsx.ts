/**
 * EÜR eines Jahres als Excel-Datei im Aufbau der bisherigen EUR.xlsx:
 * Blätter Einnahmen, Ausgaben, Investition, Finanzierung und „Dashboard Einnahme-Ausgaben“
 * mit Formeln (Netto je Zeile, Summen im Dashboard), damit in Excel weitergerechnet werden kann.
 *
 * Abweichungen von der Vorlage (bewusst):
 * - nur ein Jahr je Datei (die Vorlage summierte alle Jahre)
 * - Investition: zusätzliche Spalten „Restwert 31.12.“, „Investition (Abfluss)“ und
 *   „abziehbare Vorsteuer“; die Cash-Flow-Rechnung nutzt die Anschaffungskosten
 *   (für Kleinunternehmer brutto) statt des Nettobetrags
 * - Netto je Zeile kaufmännisch auf Cent gerundet – wie in der App
 */
import { eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { firmen } from './db/schema';
import { euerBericht } from './euer';
import { erzeugeXlsx, type Blatt, type Stil, type Zelle } from './xlsx';
import { FINANZIERUNGSARTEN, KURS_SKALA } from '#lib/domain/euer.js';
import { METHODEN } from '#lib/domain/afa.js';

const EURO = '#,##0.00\\ "€"';
const PROZENT = '0.0%';
const S = {
	titel: { fett: true, groesse: 18 } as Stil,
	kopf: { fett: true } as Stil,
	kopfRechts: { fett: true, ausrichtung: 'rechts' } as Stil,
	euro: { format: EURO } as Stil,
	prozent: { format: PROZENT } as Stil,
	text: { umbruch: true, oben: true } as Stil,
	hinweis: { groesse: 9 } as Stil,
	abschnitt: { fett: true, groesse: 12, rahmen: 'unten' } as Stil,
	gruppe: { fett: true } as Stil,
	posten: { oben: true } as Stil,
	summeText: { fett: true, oben: true } as Stil,
	summe: { fett: true, format: EURO, rahmen: 'summe' } as Stil,
	ergebnisText: { fett: true } as Stil,
	ergebnis: { fett: true, format: EURO, rahmen: 'ergebnis' } as Stil,
	betrag: { format: EURO } as Stil
};

const euro = (cent: number) => Math.round(cent) / 100;
const z = (w: Zelle['w'], s?: Stil): Zelle => ({ w, s });
const datum = (iso: string | null | undefined) => (iso ? { datum: iso } : null);

export function euerXlsx(db: DB, firmaId: number, jahr: number): Buffer {
	const b = euerBericht(db, firmaId, jahr);
	const e = b.ergebnis;
	const firma = db.select({ name: firmen.name }).from(firmen).where(eq(firmen.id, firmaId)).get();

	// ---------------------------------------------------------------- Einnahmen
	const einnahmen: Blatt = {
		name: 'Einnahmen',
		breiten: [9.1, 15, 15, 14, 42, 15, 8, 15, 40],
		fixiereBisZeile: 3,
		zeilen: [
			[z(`Erfassung der Einnahmen ${jahr}`, S.titel)],
			[],
			[
				z('Beleg Nr.', S.kopfRechts),
				z('Rechnungsdatum', S.kopfRechts),
				z('Zahlungsdatum', S.kopfRechts),
				z('Rechnungs-Nr.', S.kopf),
				z('Beleg - Geschäftsvorgang', S.kopf),
				z('Betrag brutto', S.kopfRechts),
				z('UST', S.kopfRechts),
				z('Betrag Netto', S.kopfRechts),
				z('Bemerkung', S.kopf)
			],
			...b.einnahmen.map((x, i) => {
				const r = i + 4;
				const netto = x.betragCent - x.ustCent;
				const satz = netto ? Math.round((x.ustCent / netto) * 1000) / 1000 : 0;
				return [
					i + 1,
					datum(x.rechnungsdatum),
					datum(x.datum),
					x.nummer ?? '',
					x.kunde || 'Dienstleistung',
					z(euro(x.betragCent), S.euro),
					z(satz, S.prozent),
					z({ formel: `ROUND(F${r}/(1+G${r}),2)`, wert: euro(netto) }, S.euro),
					x.geschaetzt ? 'Zahlungsdatum vorläufig (Rechnungsdatum aus invoiz-Import)' : ''
				];
			})
		]
	};
	const eEnde = Math.max(4, b.einnahmen.length + 3);

	// ---------------------------------------------------------------- Ausgaben
	const ausgaben: Blatt = {
		name: 'Ausgaben',
		breiten: [9.1, 15, 15, 48, 15, 8, 15, 24],
		fixiereBisZeile: 3,
		zeilen: [
			[z(`Erfassung der Ausgaben ${jahr}`, S.titel)],
			[],
			[
				z('Beleg Nr.', S.kopfRechts),
				z('Rechnungsdatum', S.kopfRechts),
				z('Zahlungsdatum', S.kopfRechts),
				z('Beleg - Geschäftsvorgang', S.kopf),
				z('Betrag brutto', S.kopfRechts),
				z('UST', S.kopfRechts),
				z('Betrag Netto', S.kopfRechts),
				z('Bemerkung', S.kopf)
			],
			...b.ausgaben.map((a, i) => {
				const r = i + 4;
				const text = a.empfaenger
					? `${a.beschreibung || a.empfaenger}${a.beschreibung ? ` (${a.empfaenger})` : ''}`
					: a.beschreibung;
				return [
					/^\d+$/.test(a.nummer) ? Number(a.nummer) : a.nummer,
					datum(a.belegdatum),
					datum(a.zahlungsdatum),
					text,
					z(euro(a.betragBruttoCent), S.euro),
					z(a.steuersatzHundertstel / 10000, S.prozent),
					z({ formel: `ROUND(E${r}/(1+F${r}),2)`, wert: euro(a.betragNettoCent) }, S.euro),
					a.bemerkung
				];
			})
		]
	};
	const aEnde = Math.max(4, b.ausgaben.length + 3);

	// ---------------------------------------------------------------- Investition
	const investition: Blatt = {
		name: 'Investition',
		breiten: [16, 32, 15, 8, 15, 30, 14, 16, 16, 18, 16],
		fixiereBisZeile: 4,
		zeilen: [
			[z(`Investitionen ${jahr}`, S.titel)],
			[],
			[],
			[
				z('Datum Anschaffung/Herstellung', S.kopfRechts),
				z('Bezeichnung Anlagengut', S.kopf),
				z('Betrag brutto', S.kopfRechts),
				z('UST', S.kopfRechts),
				z('Betrag Netto', S.kopfRechts),
				z('Abschreibung', S.kopf),
				z('Nutzungsdauer (Jahre)', S.kopfRechts),
				z(`Abschreibungsbetrag ${jahr}`, S.kopfRechts),
				z('Restwert 31.12.', S.kopfRechts),
				z(`Investition ${jahr} (Abfluss)`, S.kopfRechts),
				z('abziehbare Vorsteuer', S.kopfRechts)
			],
			...b.anlagenverzeichnis.map((a, i) => {
				const r = i + 5;
				return [
					datum(a.anschaffungsdatum),
					a.bezeichnung,
					z(euro(a.betragBruttoCent), S.euro),
					z(a.steuersatzHundertstel / 10000, S.prozent),
					z({ formel: `ROUND(C${r}/(1+D${r}),2)` }, S.euro),
					METHODEN[a.methode].titel,
					a.methode === 'linear' ? a.nutzungsdauerJahre : a.methode === 'sammelposten' ? 5 : 1,
					z(euro(a.afaCent), S.euro),
					z(euro(a.restwertEndeCent), S.euro),
					z(euro(a.investitionCent), S.euro),
					z(euro(a.vorsteuerCent), S.euro)
				];
			})
		]
	};
	const iEnde = Math.max(5, b.anlagenverzeichnis.length + 4);

	// ---------------------------------------------------------------- Finanzierung
	const finanzierung: Blatt = {
		name: 'Finanzierung',
		breiten: [14, 60, 15],
		fixiereBisZeile: 4,
		zeilen: [
			[z(`Finanzierung ${jahr}`, S.titel)],
			[],
			[],
			[
				z('Datum', S.kopfRechts),
				z('Einlage - Darlehen - Tilgung - Entnahme', S.kopf),
				z('Betrag', S.kopfRechts)
			],
			...b.finanzierungen.map((f) => [
				datum(f.datum),
				f.beschreibung && f.beschreibung !== FINANZIERUNGSARTEN[f.art].titel
					? `${FINANZIERUNGSARTEN[f.art].titel} – ${f.beschreibung}`
					: FINANZIERUNGSARTEN[f.art].titel,
				z(euro(f.wirkungCent), S.euro)
			])
		]
	};
	const fEnde = Math.max(5, b.finanzierungen.length + 4);

	// ---------------------------------------------------------------- Dashboard
	const w = (cent: number) => euro(cent);
	const posten = (
		text: string,
		formel: string,
		cent: number,
		hinweis = '',
		stil = S.betrag
	): Zelle[] => [
		z(null),
		z(null),
		z(text, S.posten),
		z({ formel, wert: w(cent) }, stil),
		z(hinweis, S.hinweis)
	];
	const summe = (
		text: string,
		formel: string,
		cent: number,
		hinweis = '',
		ergebnis = false
	): Zelle[] => [
		z(null),
		z(null),
		z(text, ergebnis ? S.ergebnisText : S.summeText),
		z({ formel, wert: w(cent) }, ergebnis ? S.ergebnis : S.summe),
		z(hinweis, S.hinweis)
	];
	const kurs = b.waehrung && b.kurs ? b.kurs.kursE8 / KURS_SKALA : null;
	const fremd = kurs
		? [
				z(null),
				z(null),
				z(null),
				z(null),
				z(null),
				z(null),
				z(`Jahresmittelkurs (1 EUR = … ${b.waehrung}):`),
				z(kurs, { format: '0.00000000' }),
				z(b.kurs!.quelle, S.hinweis)
			]
		: [];
	const dashboard: Blatt = {
		name: 'Dashboard Einnahme-Ausgaben',
		breiten: kurs ? [2.7, 1, 47, 21, 21, 52, 30, 14, 20] : [2.7, 1, 47, 21, 52, 4, 30, 14, 20],
		gitternetz: false,
		zeilen: [
			[z(null), z(null), z(`${firma?.name ?? ''} – EÜR ${jahr}`.replace(/^ – /, ''), S.titel)],
			[z(null), z(null), z('GEWINN - RECHNUNG', S.abschnitt), z(null, S.abschnitt)],
			[z(null), z(null), z('Betriebseinnahmen', S.gruppe)],
			posten('Einnahmen Netto', `SUM(Einnahmen!H4:H${eEnde})`, e.einnahmenNetto),
			posten(
				'Vereinnahmte Umsatzsteuer',
				`SUM(Einnahmen!F4:F${eEnde})-SUM(Einnahmen!H4:H${eEnde})`,
				e.vereinnahmteUst
			),
			summe('= Summe Betriebseinnahmen', 'D4+D5', e.summeEinnahmen, 'Werte aus Tabelle Einnahmen'),
			[z(null), z(null), z('Betriebsausgaben', S.gruppe)],
			posten(
				'Ausgaben netto',
				`SUM(Ausgaben!G4:G${aEnde})`,
				e.ausgabenNetto,
				'Werte aus Tabelle Ausgaben'
			),
			posten(
				'enthaltene Vorsteuer',
				`SUM(Ausgaben!E4:E${aEnde})-SUM(Ausgaben!G4:G${aEnde})+SUM(Investition!K5:K${iEnde})`,
				e.enthalteneVorsteuer,
				'Werte aus Tabellen Ausgaben und Investition'
			),
			posten(
				'Abschreibungen',
				`SUM(Investition!H5:H${iEnde})`,
				e.abschreibungen,
				'Werte aus Tabelle Investition'
			),
			summe('= Summe Betriebsausgaben', 'SUM(D8:D10)', e.summeAusgaben),
			summe(
				'= Gewinn / Verlust',
				'D6-D11',
				e.gewinn,
				'Differenz Summe Betriebseinnahmen - Summe Betriebsausgaben',
				true
			),
			fremd,
			[z(null), z(null), z('CASH-FLOW - RECHNUNG', S.abschnitt), z(null, S.abschnitt)],
			posten(
				'Abschreibungen',
				'D10',
				e.abschreibungen,
				'nicht zahlungswirksam, wird wieder addiert'
			),
			posten(
				'Summe Investition',
				`-SUM(Investition!J5:J${iEnde})`,
				-e.investitionen,
				'Werte aus Tabelle Investition'
			),
			posten(
				'Summe Finanzierung - Entnahme',
				`SUM(Finanzierung!C5:C${fEnde})`,
				e.finanzierung,
				'Werte aus Tabelle Finanzierung'
			),
			summe(
				'= Cash-Flow Invest. Finanzierung - Entnahme',
				'SUM(D15:D17)',
				e.cashFlow,
				'= Abschreibungen + Einlagen + Darlehen - Investitionen - Tilgungen - Entnahmen'
			),
			summe('Überschuss / Defizit', 'D12+D18', e.ueberschuss, '= Gewinn + Cash-Flow', true),
			[],
			[],
			[
				z(null),
				z('Dieses Dashboard ermittelt Gewinn und finanziellen Überschuss des Geschäftsjahres.')
			],
			[
				z(null),
				z(null),
				z(
					'* Gewinn = Betriebseinnahmen - Betriebsausgaben - Abschreibungen, jeweils nach Zahlungsdatum'
				)
			],
			[
				z(null),
				z(null),
				z(
					'* Die Cash-Flow-Rechnung berücksichtigt Einlagen, Darlehen, Tilgungen und Privatentnahmen.'
				)
			],
			[
				z(null),
				z(null),
				z('* Überschuss / Defizit entspricht der Veränderung der Geschäftskonten im Jahr.')
			],
			...(b.kleinunternehmer
				? [
						[
							z(null),
							z(null),
							z(
								'* Kleinunternehmer (§ 19 UStG): kein Vorsteuerabzug – in der Anlage EÜR zählen die Ausgaben brutto; die Aufteilung in netto und Vorsteuer dient nur dem Vergleich.'
							)
						]
					]
				: []),
			[
				z(null),
				z(null),
				z(`Erstellt mit Rechenschaft am ${new Date().toLocaleDateString('de-DE')}`, S.hinweis)
			]
		]
	};

	if (kurs) {
		// Gewinn-Rechnung zusätzlich in Fremdwährung: Spalte E = D × Kurs (H13); Hinweise rücken nach F
		const fmt = `#,##0.00\\ "${b.waehrung}"`;
		dashboard.zeilen[1] = [
			z(null),
			z(null),
			z('GEWINN - RECHNUNG', S.abschnitt),
			z('EUR', { ...S.abschnitt, ausrichtung: 'rechts' }),
			z(b.waehrung, { ...S.abschnitt, ausrichtung: 'rechts' })
		];
		for (let r = 4; r <= 12; r++) {
			const zeile = dashboard.zeilen[r - 1] as Zelle[];
			const d = zeile[3];
			if (!d || !d.w || typeof d.w !== 'object' || !('formel' in d.w)) continue;
			const wert =
				typeof d.w.wert === 'number' ? Math.round(d.w.wert * kurs * 100) / 100 : undefined;
			zeile.splice(4, 0, z({ formel: `D${r}*$H$13`, wert }, { ...d.s, format: fmt }));
		}
	}
	return erzeugeXlsx([einnahmen, ausgaben, investition, finanzierung, dashboard], { aktiv: 4 });
}
