/**
 * Grobe Schätzung der Einkommensteuer für ein Jahr – zur Orientierung, wie viel vom Gewinn
 * zurückgelegt werden sollte. Ersetzt keine Steuerberechnung (keine Kinderfreibeträge,
 * Progressionsvorbehalt, Verlustvorträge usw.).
 *
 * Quellen (Stand 11/2026, bitte bei Abweichungen den Gesetzestext prüfen):
 * - Tarif § 32a Abs. 1 EStG 2023–2026, Werte laut finanz-tools.de (Formeln je Jahr).
 * - Solidaritätszuschlag: Freigrenzen § 3 Abs. 3 SolZG (2024: 18.130 €, 2025: 19.950 €,
 *   2026: 20.350 €, doppelt bei Zusammenveranlagung), Milderungszone 11,9 % (§ 4 SolZG).
 * - Gewerbesteuer: Freibetrag 24.500 € (§ 11 GewStG), Messzahl 3,5 %,
 *   Anrechnung auf die Einkommensteuer bis zum 4-fachen Messbetrag (§ 35 EStG).
 * - Kapitalerträge: Abgeltungsteuer 25 % zzgl. Soli, Sparer-Pauschbetrag 1.000/2.000 € (§ 20 Abs. 9 EStG).
 */

interface Tarif {
	gfb: number;
	zone2Ende: number;
	zone3Ende: number;
	a: number;
	b: number;
	c: number;
	d: number;
	e: number;
	soliFreigrenze: number;
}

export const TARIFE: Record<number, Tarif> = {
	2023: {
		gfb: 10908,
		zone2Ende: 15999,
		zone3Ende: 62809,
		a: 979.18,
		b: 192.59,
		c: 966.53,
		d: 9972.98,
		e: 18307.73,
		soliFreigrenze: 17543
	},
	2024: {
		gfb: 11784,
		zone2Ende: 17005,
		zone3Ende: 66760,
		a: 954.8,
		b: 181.19,
		c: 991.21,
		d: 10636.31,
		e: 18971.06,
		soliFreigrenze: 18130
	},
	2025: {
		gfb: 12096,
		zone2Ende: 17443,
		zone3Ende: 68480,
		a: 932.3,
		b: 176.64,
		c: 1015.13,
		d: 10911.92,
		e: 19246.67,
		soliFreigrenze: 19950
	},
	2026: {
		gfb: 12348,
		zone2Ende: 17799,
		zone3Ende: 69878,
		a: 914.51,
		b: 173.1,
		c: 1034.87,
		d: 11135.63,
		e: 19470.38,
		soliFreigrenze: 20350
	}
};

/** Nächstliegender bekannter Tarif; `genau` = false, wenn ein anderes Jahr verwendet wird. */
export function tarifFuer(jahr: number) {
	const jahre = Object.keys(TARIFE).map(Number);
	const j = jahre.includes(jahr)
		? jahr
		: jahr < Math.min(...jahre)
			? Math.min(...jahre)
			: Math.max(...jahre);
	return { jahr: j, tarif: TARIFE[j], genau: j === jahr };
}

/** Tarifliche Einkommensteuer in Euro (ganze Euro, abgerundet) für ein zvE in Euro. */
export function einkommensteuerGrundtarif(zvEEuro: number, t: Tarif): number {
	const x = Math.floor(Math.max(0, zvEEuro));
	let st: number;
	if (x <= t.gfb) st = 0;
	else if (x <= t.zone2Ende) {
		const y = (x - t.gfb) / 10000;
		st = (t.a * y + 1400) * y;
	} else if (x <= t.zone3Ende) {
		const z = (x - t.zone2Ende) / 10000;
		st = (t.b * z + 2397) * z + t.c;
	} else if (x <= 277825) st = 0.42 * x - t.d;
	else st = 0.45 * x - t.e;
	return Math.floor(st + 1e-9);
}

export function einkommensteuer(zvEEuro: number, t: Tarif, zusammen: boolean) {
	return zusammen
		? 2 * einkommensteuerGrundtarif(zvEEuro / 2, t)
		: einkommensteuerGrundtarif(zvEEuro, t);
}

export function solidaritaetszuschlag(estEuro: number, t: Tarif, zusammen: boolean) {
	const grenze = t.soliFreigrenze * (zusammen ? 2 : 1);
	if (estEuro <= grenze) return 0;
	return Math.round(Math.min(estEuro * 0.055, (estEuro - grenze) * 0.119) * 100) / 100;
}

// ------------------------------------------------------------------ Eingaben

export interface SchaetzungEingaben {
	veranlagung: 'einzel' | 'zusammen';
	/** Bruttoarbeitslohn (bei Zusammenveranlagung beider Partner). */
	arbeitslohn: number;
	/** Werbungskosten; mindestens der Arbeitnehmer-Pauschbetrag wird angesetzt. */
	werbungskosten: number;
	lohnsteuer: number;
	soliEinbehalten: number;
	kirchensteuerEinbehalten: number;
	vermietung: number;
	sonstigeEinkuenfte: number;
	/** Sonderausgaben, Vorsorgeaufwendungen, außergewöhnliche Belastungen. */
	abzuege: number;
	vorauszahlungen: number;
	kapitalertraege: number;
	kapitalsteuerEinbehalten: number;
	kirchensteuerSatz: 0 | 8 | 9;
	hebesatz: number;
}

export const STANDARD_EINGABEN: SchaetzungEingaben = {
	veranlagung: 'einzel',
	arbeitslohn: 0,
	werbungskosten: 0,
	lohnsteuer: 0,
	soliEinbehalten: 0,
	kirchensteuerEinbehalten: 0,
	vermietung: 0,
	sonstigeEinkuenfte: 0,
	abzuege: 0,
	vorauszahlungen: 0,
	kapitalertraege: 0,
	kapitalsteuerEinbehalten: 0,
	kirchensteuerSatz: 0,
	hebesatz: 400
};

/** Arbeitnehmer-Pauschbetrag (§ 9a EStG), seit 2023 1.230 €. */
export const ARBEITNEHMER_PAUSCHBETRAG = 1230;
export const GEWERBE_FREIBETRAG = 24500;

const r2 = (x: number) => Math.round(x * 100) / 100;

function steuernAufZvE(zvE: number, t: Tarif, e: SchaetzungEingaben, anrechnungGewSt: number) {
	const zusammen = e.veranlagung === 'zusammen';
	const tariflich = einkommensteuer(zvE, t, zusammen);
	const anrechnung = Math.min(anrechnungGewSt, tariflich);
	const est = tariflich - anrechnung;
	const soli = solidaritaetszuschlag(est, t, zusammen);
	const kist = r2((est * e.kirchensteuerSatz) / 100);
	return { tariflich, anrechnung, est, soli, kist, summe: r2(est + soli + kist) };
}

/** Alle Beträge in Euro. `gewinn` = Gewinn laut EÜR. */
export function schaetzeSteuer(jahr: number, gewinn: number, e: SchaetzungEingaben) {
	const { tarif, jahr: tarifJahr, genau } = tarifFuer(jahr);
	const zusammen = e.veranlagung === 'zusammen';

	// Gewerbesteuer (vereinfachte Annahme: Gewerbeertrag = Gewinn)
	const ertrag = Math.floor(Math.max(0, gewinn - GEWERBE_FREIBETRAG) / 100) * 100;
	const messbetrag = r2(ertrag * 0.035);
	const gewerbesteuer = r2((messbetrag * e.hebesatz) / 100);
	const anrechnungGewSt = Math.min(r2(messbetrag * 4), gewerbesteuer);

	const nichtselbstaendig =
		e.arbeitslohn > 0
			? Math.max(0, e.arbeitslohn - Math.max(e.werbungskosten, ARBEITNEHMER_PAUSCHBETRAG))
			: 0;
	const sonderausgabenPausch = zusammen ? 72 : 36;
	const einkuenfte = r2(gewinn + nichtselbstaendig + e.vermietung + e.sonstigeEinkuenfte);
	const abzuege = Math.max(e.abzuege, sonderausgabenPausch);
	const zvE = Math.max(0, Math.floor(einkuenfte - abzuege));

	const mit = steuernAufZvE(zvE, tarif, e, anrechnungGewSt);
	const zvEOhneGewerbe = Math.max(0, Math.floor(einkuenfte - gewinn - abzuege));
	const ohne = steuernAufZvE(zvEOhneGewerbe, tarif, e, 0);

	const einbehalten = r2(
		e.lohnsteuer + e.soliEinbehalten + e.kirchensteuerEinbehalten + e.vorauszahlungen
	);

	// Kapitalerträge: Abgeltungsteuer separat
	const pausch = zusammen ? 2000 : 1000;
	const kapBasis = Math.max(0, e.kapitalertraege - pausch);
	// Abgeltungsteuer 25 % + Soli 5,5 % davon; Kirchensteuer auf Kapitalerträge wird nicht geschätzt
	const kapSteuer = r2(kapBasis * 0.25 * 1.055);
	return {
		tarifJahr,
		tarifGenau: genau,
		gewinn,
		nichtselbstaendig,
		einkuenfte,
		abzuege,
		zvE,
		einkommensteuerTariflich: mit.tariflich,
		anrechnungGewerbesteuer: mit.anrechnung,
		einkommensteuer: mit.est,
		soli: mit.soli,
		kirchensteuer: mit.kist,
		steuerGesamt: mit.summe,
		einbehalten,
		/** Positiv = Nachzahlung, negativ = Erstattung (ohne Gewerbesteuer). */
		nachzahlung: r2(mit.summe - einbehalten),
		/** Mehrsteuer durch das Gewerbe (ESt/Soli/KiSt) + Gewerbesteuer. */
		anteilGewerbe: r2(mit.summe - ohne.summe + gewerbesteuer),
		gewerbesteuer,
		messbetrag,
		durchschnittssatz: zvE > 0 ? mit.est / zvE : 0,
		kapital: {
			basis: kapBasis,
			steuer: kapSteuer,
			einbehalten: e.kapitalsteuerEinbehalten,
			differenz: r2(kapSteuer - e.kapitalsteuerEinbehalten)
		}
	};
}

export type Schaetzung = ReturnType<typeof schaetzeSteuer>;

/** Formularwerte („1.234,56“) in Eingaben umwandeln; ungültige Zahlen → Fehler je Feld. */
export function leseEingaben(f: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	const zahl = (k: keyof SchaetzungEingaben, negativErlaubt = false) => {
		const s = (f[k] ?? '').trim().replace(/\s|€/g, '');
		if (s === '') return 0;
		const n = Number(
			s.includes(',')
				? s.replace(/\./g, '').replace(',', '.')
				: /^-?\d{1,3}(\.\d{3})+$/.test(s)
					? s.replace(/\./g, '')
					: s
		);
		if (!Number.isFinite(n) || (!negativErlaubt && n < 0)) {
			fehler[k] = 'Ungültiger Betrag';
			return 0;
		}
		return r2(n);
	};
	const kist = Number(f.kirchensteuerSatz);
	const werte: SchaetzungEingaben = {
		veranlagung: f.veranlagung === 'zusammen' ? 'zusammen' : 'einzel',
		arbeitslohn: zahl('arbeitslohn'),
		werbungskosten: zahl('werbungskosten'),
		lohnsteuer: zahl('lohnsteuer'),
		soliEinbehalten: zahl('soliEinbehalten'),
		kirchensteuerEinbehalten: zahl('kirchensteuerEinbehalten'),
		vermietung: zahl('vermietung', true),
		sonstigeEinkuenfte: zahl('sonstigeEinkuenfte', true),
		abzuege: zahl('abzuege'),
		vorauszahlungen: zahl('vorauszahlungen'),
		kapitalertraege: zahl('kapitalertraege'),
		kapitalsteuerEinbehalten: zahl('kapitalsteuerEinbehalten'),
		kirchensteuerSatz: kist === 8 || kist === 9 ? kist : 0,
		hebesatz: zahl('hebesatz') || 400
	};
	return { werte, fehler, ok: Object.keys(fehler).length === 0 };
}
