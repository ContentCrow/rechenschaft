import type { EuerErgebnis } from './euer';

export type ZeilenArt = 'kopf' | 'posten' | 'summe' | 'ergebnis';

/** Zeilen des Berichts in der Reihenfolge der bisherigen Excel-Vorlage. */
export const EUER_ZEILEN: {
	art: ZeilenArt;
	text: string;
	feld?: keyof EuerErgebnis;
	erklaerung?: string;
}[] = [
	{ art: 'kopf', text: 'Gewinn-Rechnung' },
	{
		art: 'posten',
		text: 'Betriebseinnahmen netto',
		feld: 'einnahmenNetto',
		erklaerung: 'Zahlungseingänge des Jahres'
	},
	{ art: 'posten', text: 'Vereinnahmte Umsatzsteuer', feld: 'vereinnahmteUst' },
	{ art: 'summe', text: '= Summe Betriebseinnahmen', feld: 'summeEinnahmen' },
	{
		art: 'posten',
		text: 'Betriebsausgaben netto',
		feld: 'ausgabenNetto',
		erklaerung: 'im Jahr bezahlte Ausgaben'
	},
	{ art: 'posten', text: 'Enthaltene Vorsteuer', feld: 'enthalteneVorsteuer' },
	{
		art: 'posten',
		text: 'Abschreibungen',
		feld: 'abschreibungen',
		erklaerung: 'AfA laut Anlagenverzeichnis'
	},
	{ art: 'summe', text: '= Summe Betriebsausgaben', feld: 'summeAusgaben' },
	{ art: 'ergebnis', text: '= Gewinn / Verlust', feld: 'gewinn' },
	{ art: 'kopf', text: 'Cash-Flow-Rechnung' },
	{ art: 'posten', text: 'Abschreibungen (nicht zahlungswirksam)', feld: 'abschreibungen' },
	{ art: 'posten', text: 'Summe Investitionen', feld: 'investitionen', erklaerung: 'als Abzug' },
	{ art: 'posten', text: 'Summe Finanzierung − Entnahmen', feld: 'finanzierung' },
	{ art: 'summe', text: '= Cash-Flow Investition / Finanzierung / Entnahmen', feld: 'cashFlow' },
	{
		art: 'ergebnis',
		text: '= Überschuss / Defizit',
		feld: 'ueberschuss',
		erklaerung: 'Gewinn + Cash-Flow'
	}
];

/** Vorzeichen für die Anzeige: Investitionen werden abgezogen. */
export const anzeigeWert = (feld: keyof EuerErgebnis, wert: number) =>
	feld === 'investitionen' ? -wert : wert;
