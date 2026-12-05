/** Ersetzt {schluessel} durch Werte. Unbekannte Platzhalter bleiben sichtbar stehen. */
export function ersetzePlatzhalter(
	text: string,
	werte: Record<string, string | number | null | undefined>
): string {
	return text.replace(/\{([a-z0-9_]+)\}/g, (ganz, key: string) => {
		const w = werte[key];
		return w === undefined || w === null ? ganz : String(w);
	});
}

export const PLATZHALTER = {
	rechnung_nr: 'Rechnungsnummer',
	rechnungsdatum: 'Rechnungsdatum',
	faelligkeit: 'Fälligkeitsdatum',
	zahlungsziel_tage: 'Zahlungsziel in Tagen',
	betrag: 'Rechnungsbetrag',
	kunde: 'Kundenname',
	anrede: 'Briefanrede',
	firma: 'Eigener Firmenname',
	iban: 'IBAN',
	bic: 'BIC',
	bank: 'Bankname',
	steuernummer: 'Steuernummer',
	storno_zu_nr: 'Nr. der stornierten Rechnung',
	storno_zu_datum: 'Datum der stornierten Rechnung',
	angebot_nr: 'Angebotsnummer',
	angebotsdatum: 'Angebotsdatum',
	gueltig_bis: 'Angebot gültig bis',
	inhaber: 'Inhaber (Vor- und Nachname)'
} as const;

export interface Segment {
	text: string;
	platzhalter: boolean;
	bekannt: boolean;
}

/** Zerlegt einen Text für die Vorschau: Platzhalter werden durch Beispielwerte ersetzt und markiert. */
export function vorschauSegmente(
	text: string,
	werte: Record<string, string | number | null | undefined>
): Segment[] {
	const segmente: Segment[] = [];
	let letzter = 0;
	for (const m of text.matchAll(/\{([a-z0-9_]+)\}/g)) {
		if (m.index! > letzter)
			segmente.push({ text: text.slice(letzter, m.index), platzhalter: false, bekannt: true });
		const w = werte[m[1]];
		const bekannt = w !== undefined && w !== null;
		segmente.push({ text: bekannt ? String(w) : m[0], platzhalter: true, bekannt });
		letzter = m.index! + m[0].length;
	}
	if (letzter < text.length)
		segmente.push({ text: text.slice(letzter), platzhalter: false, bekannt: true });
	return segmente;
}
