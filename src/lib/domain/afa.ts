/**
 * Abschreibung (AfA) von Anlagegütern für die Einnahmen-Überschuss-Rechnung.
 *
 * Rechtsstand nach meinem Verständnis (bitte mit Steuerberatung/Finanzamt abgleichen):
 * - § 6 Abs. 2 EStG (GWG): Anschaffungskosten ohne enthaltene Vorsteuer bis 800 € → Sofortabzug
 *   im Jahr der Anschaffung. Die Grenze gilt netto, auch wenn – wie bei Kleinunternehmern – kein
 *   Vorsteuerabzug möglich ist; abgezogen wird dann der Bruttobetrag.
 * - § 6 Abs. 2a EStG (Sammelposten): netto über 250 € bis 1.000 € → 20 % pro Jahr über 5 Jahre,
 *   unabhängig vom Anschaffungsmonat. Das Wahlrecht gilt einheitlich für alle Güter dieser
 *   Größe eines Wirtschaftsjahres.
 * - § 7 Abs. 1 EStG (linear): Anschaffungskosten / Nutzungsdauer; im Anschaffungsjahr nur
 *   die Monate ab dem Anschaffungsmonat (pro rata temporis).
 * - BMF-Schreiben vom 22.02.2022: Computerhardware und Software zur Dateneingabe und
 *   -verarbeitung dürfen mit einer Nutzungsdauer von 1 Jahr im Anschaffungsjahr voll
 *   abgeschrieben werden.
 * - Bis 250 € netto: sofort als Betriebsausgabe, kein Verzeichnis nötig.
 */

import { nettoAusBruttoCent, parseBetragCent, parseProzentHs } from './geld';
import { istIsoDatum, parseDatum } from './datum';

export type AfaMethode = 'linear' | 'gwg' | 'sammelposten' | 'digital' | 'sofort';

export const GRENZE_SOFORT_CENT = 250_00;
export const GRENZE_GWG_CENT = 800_00;
export const GRENZE_SAMMELPOSTEN_CENT = 1_000_00;

export const METHODEN: Record<AfaMethode, { titel: string; kurz: string }> = {
	sofort: {
		titel: 'Sofort als Betriebsausgabe (bis 250 € netto)',
		kurz: 'Sofortabzug ≤ 250 €'
	},
	gwg: {
		titel: 'Geringwertiges Wirtschaftsgut – Sofortabschreibung (bis 800 € netto)',
		kurz: 'GWG ≤ 800 €'
	},
	sammelposten: {
		titel: 'Sammelposten – 5 Jahre je 20 % (über 250 € bis 1.000 € netto)',
		kurz: 'Sammelposten'
	},
	digital: {
		titel: 'Computerhardware/Software – Nutzungsdauer 1 Jahr (BMF 22.02.2022)',
		kurz: 'Digital 1 Jahr'
	},
	linear: {
		titel: 'Linear über die Nutzungsdauer (monatsgenau)',
		kurz: 'Linear'
	}
};

export interface AnlageFuerAfa {
	anschaffungsdatum: string;
	anschaffungskostenCent: number;
	methode: AfaMethode;
	nutzungsdauerJahre: number;
}

export interface AfaJahr {
	jahr: number;
	afaCent: number;
	/** Restbuchwert am Jahresende. */
	restwertCent: number;
}

const gerundet = (zaehler: number, nenner: number) => {
	const q = zaehler / nenner;
	return q < 0 ? -Math.round(-q) : Math.round(q);
};

/**
 * Abschreibungsplan. Gerundet wird kumuliert, damit die Summe exakt den
 * Anschaffungskosten entspricht (keine Rundungsreste im letzten Jahr).
 */
export function afaPlan(a: AnlageFuerAfa): AfaJahr[] {
	const ak = a.anschaffungskostenCent;
	const jahr = Number(a.anschaffungsdatum.slice(0, 4));
	const monat = Number(a.anschaffungsdatum.slice(5, 7));
	if (a.methode === 'sofort' || a.methode === 'gwg' || a.methode === 'digital')
		return [{ jahr, afaCent: ak, restwertCent: 0 }];
	if (a.methode === 'sammelposten') {
		const plan: AfaJahr[] = [];
		let bisher = 0;
		for (let k = 1; k <= 5; k++) {
			const kumuliert = gerundet(ak * k, 5);
			plan.push({ jahr: jahr + k - 1, afaCent: kumuliert - bisher, restwertCent: ak - kumuliert });
			bisher = kumuliert;
		}
		return plan;
	}
	const gesamtMonate = Math.max(1, a.nutzungsdauerJahre) * 12;
	const ersteMonate = 13 - monat;
	const plan: AfaJahr[] = [];
	let bisher = 0;
	for (let j = jahr; bisher < ak || plan.length === 0; j++) {
		const monate = Math.min(gesamtMonate, ersteMonate + 12 * (j - jahr));
		const kumuliert = gerundet(ak * monate, gesamtMonate);
		plan.push({ jahr: j, afaCent: kumuliert - bisher, restwertCent: ak - kumuliert });
		bisher = kumuliert;
		if (monate >= gesamtMonate) break;
	}
	return plan;
}

export function afaImJahr(a: AnlageFuerAfa, jahr: number): number {
	return afaPlan(a).find((p) => p.jahr === jahr)?.afaCent ?? 0;
}

/** Restbuchwert am Ende eines Jahres (vor dem Anschaffungsjahr: 0, da noch nicht vorhanden). */
export function restwertEnde(a: AnlageFuerAfa, jahr: number): number {
	const plan = afaPlan(a);
	if (jahr < plan[0].jahr) return 0;
	const p = [...plan].reverse().find((x) => x.jahr <= jahr);
	return p ? p.restwertCent : a.anschaffungskostenCent;
}

/** Zulässige Methoden für einen Nettobetrag (Prüfgröße ist immer netto). */
export function zulaessigeMethoden(nettoCent: number): AfaMethode[] {
	const m: AfaMethode[] = [];
	if (nettoCent <= GRENZE_SOFORT_CENT) m.push('sofort');
	if (nettoCent <= GRENZE_GWG_CENT) m.push('gwg');
	if (nettoCent > GRENZE_SOFORT_CENT && nettoCent <= GRENZE_SAMMELPOSTEN_CENT)
		m.push('sammelposten');
	m.push('digital', 'linear');
	return m;
}

/** Vorschlag: die steuerlich schnellste übliche Variante. */
export function empfohleneMethode(nettoCent: number): AfaMethode {
	if (nettoCent <= GRENZE_SOFORT_CENT) return 'sofort';
	if (nettoCent <= GRENZE_GWG_CENT) return 'gwg';
	return 'linear';
}

export function pruefeMethode(
	nettoCent: number,
	methode: AfaMethode,
	nutzungsdauerJahre: number
): string | null {
	if (!(methode in METHODEN)) return 'Unbekannte Abschreibungsart.';
	if (!zulaessigeMethoden(nettoCent).includes(methode)) {
		if (methode === 'sofort')
			return 'Sofortabzug als Betriebsausgabe nur bis 250 € netto – darüber GWG oder Abschreibung wählen.';
		if (methode === 'gwg')
			return 'Sofortabschreibung als GWG nur bis 800 € netto (ohne enthaltene Umsatzsteuer).';
		if (methode === 'sammelposten')
			return 'Sammelposten nur für Güter über 250 € bis 1.000 € netto.';
	}
	if (methode === 'linear' && (!Number.isInteger(nutzungsdauerJahre) || nutzungsdauerJahre < 1))
		return 'Nutzungsdauer in ganzen Jahren angeben (mindestens 1).';
	if (methode === 'linear' && nutzungsdauerJahre > 50) return 'Nutzungsdauer über 50 Jahre?';
	return null;
}

export interface AnlageFuerPruefung {
	bezeichnung: string;
	anschaffungsdatum: string;
	betragNettoCent: number;
	methode: AfaMethode;
}

/**
 * § 6 Abs. 2a Satz 5 EStG: Wird in einem Jahr ein Sammelposten gebildet, gehören alle
 * Güter über 250 € bis 1.000 € netto dieses Jahres hinein. Liefert Warnungen je Jahr.
 * Güter mit „digital“ sind ausgenommen (Verhältnis zum BMF-Schreiben nicht eindeutig geklärt).
 */
export function sammelpostenWarnungen(liste: AnlageFuerPruefung[]): Map<number, string[]> {
	const jeJahr = new Map<number, AnlageFuerPruefung[]>();
	for (const a of liste) {
		const j = Number(a.anschaffungsdatum.slice(0, 4));
		jeJahr.set(j, [...(jeJahr.get(j) ?? []), a]);
	}
	const warnungen = new Map<number, string[]>();
	for (const [jahr, anlagen] of jeJahr) {
		if (!anlagen.some((a) => a.methode === 'sammelposten')) continue;
		const abweichend = anlagen.filter(
			(a) =>
				a.betragNettoCent > GRENZE_SOFORT_CENT &&
				a.betragNettoCent <= GRENZE_SAMMELPOSTEN_CENT &&
				a.methode !== 'sammelposten' &&
				a.methode !== 'digital'
		);
		if (abweichend.length)
			warnungen.set(jahr, [
				`${jahr}: Es gibt einen Sammelposten, aber ${abweichend
					.map((a) => `„${a.bezeichnung}“`)
					.join(
						', '
					)} (über 250 € bis 1.000 € netto) wird anders abgeschrieben. Das Wahlrecht gilt nach § 6 Abs. 2a EStG einheitlich für alle Güter dieser Größe eines Jahres.`
			]);
	}
	return warnungen;
}

// ------------------------------------------------------------------ Formular

export interface AnlageWerte {
	bezeichnung: string;
	anschaffungsdatum: string;
	zahlungsdatum: string | null;
	betragBruttoCent: number;
	steuersatzHundertstel: number;
	betragNettoCent: number;
	methode: AfaMethode;
	nutzungsdauerJahre: number;
	bemerkung: string;
}

export function validiereAnlage(e: Record<string, string | undefined>) {
	const fehler: Record<string, string> = {};
	const t = (k: string) => (e[k] ?? '').trim();
	let brutto = 0;
	try {
		brutto = parseBetragCent(t('brutto'));
		if (brutto <= 0) fehler.brutto = 'Betrag fehlt.';
	} catch {
		fehler.brutto = 'Betrag fehlt oder ist ungültig.';
	}
	let satz = 1900;
	try {
		satz = t('steuersatz') === '' ? 0 : parseProzentHs(t('steuersatz'));
	} catch {
		fehler.steuersatz = 'Steuersatz ist ungültig.';
	}
	let anschaffungsdatum = '';
	try {
		anschaffungsdatum = istIsoDatum(t('anschaffungsdatum'))
			? t('anschaffungsdatum')
			: parseDatum(t('anschaffungsdatum'));
	} catch {
		fehler.anschaffungsdatum = 'Anschaffungsdatum fehlt oder ist ungültig.';
	}
	let zahlungsdatum: string | null = null;
	if (t('zahlungsdatum'))
		try {
			zahlungsdatum = istIsoDatum(t('zahlungsdatum'))
				? t('zahlungsdatum')
				: parseDatum(t('zahlungsdatum'));
		} catch {
			fehler.zahlungsdatum = 'Zahlungsdatum ist ungültig.';
		}
	if (!t('bezeichnung')) fehler.bezeichnung = 'Bezeichnung fehlt.';
	const netto = fehler.brutto || fehler.steuersatz ? 0 : nettoAusBruttoCent(brutto, satz);
	const methode = t('methode') as AfaMethode;
	const nd = t('nutzungsdauer') === '' ? 1 : Number(t('nutzungsdauer'));
	if (!fehler.brutto) {
		const m = pruefeMethode(netto, methode, nd);
		if (m) fehler.methode = m;
	}
	const werte: AnlageWerte = {
		bezeichnung: t('bezeichnung'),
		anschaffungsdatum,
		zahlungsdatum,
		betragBruttoCent: brutto,
		steuersatzHundertstel: satz,
		betragNettoCent: netto,
		methode,
		nutzungsdauerJahre: methode === 'linear' ? nd : 1,
		bemerkung: t('bemerkung')
	};
	return { werte, fehler, ok: Object.keys(fehler).length === 0 };
}
