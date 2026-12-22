export interface NummernkreisFormat {
	praefix: string;
	trenner: string;
	datumsformat: 'keins' | 'JJJJ' | 'JJJJMM' | 'JJ';
	stellen: number;
	suffix: string;
}

function datumsteil(format: NummernkreisFormat['datumsformat'], iso: string): string {
	const jahr = iso.slice(0, 4);
	switch (format) {
		case 'JJJJ':
			return jahr;
		case 'JJ':
			return jahr.slice(2);
		case 'JJJJMM':
			return jahr + iso.slice(5, 7);
		default:
			return '';
	}
}

/** Baut die Nummer aus den Bestandteilen, z. B. "0089" oder "RE-2027-0001". */
export function formatNummer(f: NummernkreisFormat, laufendeNr: number, datumIso: string): string {
	const teile = [
		f.praefix,
		datumsteil(f.datumsformat, datumIso),
		String(laufendeNr).padStart(f.stellen, '0'),
		f.suffix
	].filter((t) => t !== '');
	return teile.join(f.trenner);
}

export interface Zaehlerstand {
	naechsteNr: number;
	zaehlerJahr: number | null;
	jaehrlichZuruecksetzen: boolean;
	datumsformat?: NummernkreisFormat['datumsformat'];
}

/**
 * Ermittelt die zu vergebende laufende Nummer und den neuen Zählerstand.
 * Bei jährlichem Zurücksetzen beginnt ein neues Jahr wieder bei 1 – außer das Jahr steht nicht in der
 * Nummer (ältere Einstellungen): Dann wird weitergezählt, sonst gäbe es Nummern doppelt.
 */
export function vergebeNummer(z: Zaehlerstand, datumIso: string) {
	const jahr = Number(datumIso.slice(0, 4));
	const jaehrlich = z.jaehrlichZuruecksetzen && z.datumsformat !== 'keins';
	let nr = z.naechsteNr;
	if (jaehrlich && z.zaehlerJahr !== null && jahr > z.zaehlerJahr) nr = 1;
	if (jaehrlich && z.zaehlerJahr !== null && jahr < z.zaehlerJahr) {
		throw new Error(
			`Rechnungsdatum ${datumIso} liegt vor dem aktuellen Zählerjahr ${z.zaehlerJahr} – Nummer wäre nicht eindeutig.`
		);
	}
	return { laufendeNr: nr, neuerStand: { naechsteNr: nr + 1, zaehlerJahr: jahr } };
}
