import { addiereTage, formatDatum } from './datum';
import { ersetzePlatzhalter } from './platzhalter';

export interface Zahlungsbedingung {
	art: 'sofort' | 'tage' | 'vorkasse' | 'keine';
	tage: number;
	textVorlage: string;
}

export const STANDARDTEXTE: Record<Zahlungsbedingung['art'], string> = {
	sofort: 'Zahlbar sofort nach Erhalt der Rechnung ohne Abzug.',
	tage: 'Bitte überweisen Sie den Rechnungsbetrag unter Angabe der Rechnungsnummer {rechnung_nr} bis zum {faelligkeit} auf das angegebene Konto.',
	vorkasse: 'Zahlbar per Vorkasse.',
	keine: ''
};

export function faelligkeit(b: Zahlungsbedingung, rechnungsdatum: string): string | null {
	if (b.art === 'keine') return null;
	if (b.art === 'tage') return addiereTage(rechnungsdatum, b.tage);
	return rechnungsdatum;
}

export function zahlungstext(
	b: Zahlungsbedingung,
	rechnungsdatum: string,
	werte: Record<string, string> = {}
): string {
	const vorlage = b.textVorlage.trim() !== '' ? b.textVorlage : STANDARDTEXTE[b.art];
	const f = faelligkeit(b, rechnungsdatum);
	return ersetzePlatzhalter(vorlage, {
		zahlungsziel_tage: b.tage,
		faelligkeit: f ? formatDatum(f) : '',
		rechnungsdatum: formatDatum(rechnungsdatum),
		...werte
	});
}
