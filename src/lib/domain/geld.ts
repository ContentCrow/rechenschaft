/**
 * Geld- und Mengenrechnung. Alle Beträge als Integer in Cent, Mengen in Zehntausendstel,
 * Prozente in Hundertstel-Prozent. Gerundet wird kaufmännisch (half away from zero).
 */

const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const zahlFormat2 = new Intl.NumberFormat('de-DE', {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2
});

export function formatEuro(cent: number): string {
	return euroFormat.format(cent / 100);
}

/** 123456 -> "1.234,56" (ohne Währungszeichen, für Eingabefelder) */
export function formatBetrag(cent: number): string {
	return zahlFormat2.format(cent / 100);
}

/** Division mit kaufmännischer Rundung auf ganze Zahlen (BigInt, kein Gleitkommafehler). */
function dividiereGerundet(zaehler: bigint, nenner: bigint): bigint {
	const negativ = zaehler < 0n !== nenner < 0n;
	const z = zaehler < 0n ? -zaehler : zaehler;
	const n = nenner < 0n ? -nenner : nenner;
	const q = (z * 2n + n) / (n * 2n);
	return negativ ? -q : q;
}

/**
 * Liest eine deutsch oder technisch geschriebene Dezimalzahl und gibt sie skaliert als Integer zurück.
 * "1.234,56" / "1234,56" / "1234.56" / "1.250" (= 1250) / "-3,5"
 */
function parseDezimal(eingabe: string, nachkommastellen: number): number {
	let s = eingabe.trim().replace(/\s|€|%/g, '');
	if (s === '') throw new Error('Leere Eingabe');
	if (s.includes(',')) {
		s = s.replace(/\./g, '').replace(',', '.');
	} else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
		// "1.250" oder "1.250.000" = Tausenderpunkte
		s = s.replace(/\./g, '');
	}
	if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`Keine gültige Zahl: "${eingabe}"`);
	const negativ = s.startsWith('-');
	const [ganz, nach = ''] = s.replace('-', '').split('.');
	const skala = 10n ** BigInt(nachkommastellen);
	const nachAufgefuellt = nach.padEnd(nachkommastellen + 1, '0');
	const basis = BigInt(ganz) * skala + BigInt(nachAufgefuellt.slice(0, nachkommastellen) || '0');
	// Rundung anhand der nächsten Stelle
	const rest = nach.length > nachkommastellen ? BigInt(nachAufgefuellt[nachkommastellen]) : 0n;
	const wert = rest >= 5n ? basis + 1n : basis;
	return Number(negativ ? -wert : wert);
}

export function parseBetragCent(eingabe: string): number {
	return parseDezimal(eingabe, 2);
}

export function parseMengeZt(eingabe: string): number {
	return parseDezimal(eingabe, 4);
}

export function parseProzentHs(eingabe: string): number {
	return parseDezimal(eingabe, 2);
}

export function formatMenge(zt: number): string {
	return new Intl.NumberFormat('de-DE', {
		minimumFractionDigits: 2,
		maximumFractionDigits: 4
	}).format(zt / 10000);
}

export function formatProzent(hs: number): string {
	return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(hs / 100) + ' %';
}

/** Netto-Gesamtbetrag einer Position: Menge × Einzelpreis × (1 − Rabatt), auf Cent gerundet. */
export function positionGesamtCent(mengeZt: number, einzelpreisCent: number, rabattHs = 0): number {
	const z = BigInt(mengeZt) * BigInt(einzelpreisCent) * BigInt(10000 - rabattHs);
	return Number(dividiereGerundet(z, 10000n * 10000n));
}

/** Netto aus Brutto bei gegebenem Steuersatz (für Ausgaben). */
export function nettoAusBruttoCent(bruttoCent: number, steuersatzHs: number): number {
	return Number(dividiereGerundet(BigInt(bruttoCent) * 10000n, BigInt(10000 + steuersatzHs)));
}

export function bruttoAusNettoCent(nettoCent: number, steuersatzHs: number): number {
	return Number(dividiereGerundet(BigInt(nettoCent) * BigInt(10000 + steuersatzHs), 10000n));
}

export interface PositionFuerSumme {
	gesamtNettoCent: number;
	steuersatzHundertstel: number;
}

/**
 * Rechnungssummen. Umsatzsteuer wird je Steuersatz auf die Summe berechnet (nicht je Position).
 * Für Kleinunternehmer ist die Steuer immer 0.
 */
export function rechnungsSummen(positionen: PositionFuerSumme[], kleinunternehmer: boolean) {
	const netto = positionen.reduce((s, p) => s + p.gesamtNettoCent, 0);
	if (kleinunternehmer) return { nettoCent: netto, steuerCent: 0, bruttoCent: netto };
	const steuer = bruttoJeSatz(positionen).reduce((s, x) => s + x.steuerCent, 0);
	return { nettoCent: netto, steuerCent: steuer, bruttoCent: netto + steuer };
}

/** Netto, Steuer und Brutto je Steuersatz, höchster Satz zuerst (Regelbesteuerung). */
export function bruttoJeSatz(positionen: PositionFuerSumme[]) {
	const jeSatz = new Map<number, number>();
	for (const p of positionen)
		jeSatz.set(
			p.steuersatzHundertstel,
			(jeSatz.get(p.steuersatzHundertstel) ?? 0) + p.gesamtNettoCent
		);
	return [...jeSatz]
		.sort(([a], [b]) => b - a)
		.map(([satzHundertstel, nettoCent]) => {
			const steuerCent = Number(
				dividiereGerundet(BigInt(nettoCent) * BigInt(satzHundertstel), 10000n)
			);
			return { satzHundertstel, nettoCent, steuerCent, bruttoCent: nettoCent + steuerCent };
		});
}

/** Teilt einen Betrag im Verhältnis der Gewichte auf; die Summe der Teile ist immer der Betrag. */
export function verteile(betragCent: number, gewichte: number[]): number[] {
	const ganz = gewichte.reduce((s, g) => s + g, 0);
	if (ganz === 0) return gewichte.map((_, i) => (i === 0 ? betragCent : 0));
	let gewicht = 0;
	let verteilt = 0;
	return gewichte.map((g) => {
		gewicht += g;
		const bisher = Number(dividiereGerundet(BigInt(betragCent) * BigInt(gewicht), BigInt(ganz)));
		const teil = bisher - verteilt;
		verteilt = bisher;
		return teil;
	});
}
