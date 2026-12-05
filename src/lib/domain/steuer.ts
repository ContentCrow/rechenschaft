export interface Steuerstatus {
	art: 'kleinunternehmer' | 'regelbesteuert';
	versteuerung: 'soll' | 'ist' | null;
	gueltigAb: string;
	gueltigBis: string | null;
}

/** Steuerstatus, der an einem Datum gilt. */
export function steuerstatusAm(liste: Steuerstatus[], datumIso: string): Steuerstatus | null {
	return (
		liste.find(
			(s) => s.gueltigAb <= datumIso && (s.gueltigBis === null || datumIso <= s.gueltigBis)
		) ?? null
	);
}

export const KLEINUNTERNEHMER_HINWEIS = 'Gemäß § 19 Abs. 1 UStG wird keine Umsatzsteuer berechnet.';

/** Grenzen der Kleinunternehmerregelung ab 2025 (Vorjahr / laufendes Jahr), in Cent. */
export const KU_GRENZE_VORJAHR_CENT = 25_000_00;
export const KU_GRENZE_LAUFEND_CENT = 100_000_00;

export function kleinunternehmerAmpel(umsatzVorjahrCent: number, umsatzLaufendCent: number) {
	const vorjahrOk = umsatzVorjahrCent <= KU_GRENZE_VORJAHR_CENT;
	const laufendOk = umsatzLaufendCent <= KU_GRENZE_LAUFEND_CENT;
	const anteil = umsatzLaufendCent / KU_GRENZE_VORJAHR_CENT;
	let stufe: 'gruen' | 'gelb' | 'rot' = 'gruen';
	if (!vorjahrOk || !laufendOk) stufe = 'rot';
	else if (anteil >= 0.8) stufe = 'gelb';
	return { stufe, vorjahrOk, laufendOk, anteilAnVorjahresgrenze: anteil };
}
