// Empfangene E-Rechnungen (XRechnung, ZUGFeRD/Factur-X): ausgelesene Daten für Anzeige und
// Vorbefüllung einer Ausgabe. Das Original (XML bzw. PDF mit eingebettetem XML) wird unverändert
// als Beleg archiviert; diese Daten sind nur eine Lesehilfe.

export interface ERechnungPartei {
	name: string;
	strasse: string;
	plz: string;
	ort: string;
	land: string;
	ustId: string;
	email: string;
}

export interface ERechnungSteuer {
	/** Prozent in Hundertsteln (19 % = 1900); null, wenn nicht angegeben. */
	satzHs: number | null;
	kategorie: string;
	basisCent: number | null;
	betragCent: number | null;
}

export interface ERechnungPosition {
	nr: string;
	bezeichnung: string;
	beschreibung: string;
	menge: string;
	einheit: string;
	preisCent: number | null;
	nettoCent: number | null;
	satzHs: number | null;
}

export interface ERechnung {
	syntax: 'UBL' | 'CII';
	art: 'rechnung' | 'gutschrift';
	typCode: string;
	/** Spezifikationskennung (CustomizationID bzw. Guideline-ID). */
	profil: string;
	profilName: string;
	nummer: string;
	datum: string | null;
	faelligAm: string | null;
	leistungVon: string | null;
	leistungBis: string | null;
	waehrung: string;
	kaeuferReferenz: string;
	verkaeufer: ERechnungPartei;
	kaeufer: ERechnungPartei;
	ibans: string[];
	zahlungsbedingungen: string;
	bemerkungen: string[];
	nettoCent: number | null;
	steuerCent: number | null;
	bruttoCent: number | null;
	vorauszahlungCent: number | null;
	zahlbetragCent: number | null;
	steuern: ERechnungSteuer[];
	positionen: ERechnungPosition[];
	hinweise: string[];
}

/** Ergebnis der Erkennung einer hochgeladenen oder gespeicherten Datei. */
export type ERechnungFund =
	| { quelle: 'xml' | 'pdf'; anhang: string | null; rechnung: ERechnung }
	| { quelle: 'xml' | 'pdf'; anhang: string | null; fehler: string };

/** Lesbarer Name des Profils aus der Kennung (BT-24). */
export function profilName(id: string): string {
	const s = id.toLowerCase();
	const xr = /xrechnung_(\d+(?:\.\d+)*)/.exec(s);
	if (xr) return `XRechnung ${xr[1]}`;
	if (s.includes('factur-x.eu:1p0:minimum')) return 'ZUGFeRD/Factur-X MINIMUM';
	if (s.includes('factur-x.eu:1p0:basicwl')) return 'ZUGFeRD/Factur-X BASIC WL';
	if (s.includes('factur-x.eu:1p0:basic')) return 'ZUGFeRD/Factur-X BASIC';
	if (s.includes('factur-x.eu:1p0:extended')) return 'ZUGFeRD/Factur-X EXTENDED';
	if (s.includes('peppol.eu:2017:poacc:billing:3.0')) return 'Peppol BIS Billing 3.0';
	if (s.startsWith('urn:cen.eu:en16931:2017')) return 'EN 16931 (ZUGFeRD/Factur-X COMFORT)';
	return id || 'unbekanntes Profil';
}

const formatSatz = (hs: number) =>
	new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(hs / 100);

export interface AusgabeVorschlag {
	empfaenger: string;
	beschreibung: string;
	belegdatum: string;
	/** Bruttobetrag im Eingabeformat „1.234,56“. */
	brutto: string;
	steuersatz: string;
	hinweise: string[];
}

/** Vorschlag für die Felder einer Ausgabe aus einer E-Rechnung. */
export function ausgabeVorschlag(r: ERechnung): AusgabeVorschlag {
	const hinweise = [...r.hinweise];
	const brutto = r.bruttoCent ?? r.zahlbetragCent;
	// Steuersatz: der mit der größten Bemessungsgrundlage; bei mehreren Sätzen Hinweis
	const saetze = r.steuern.filter((s) => s.satzHs !== null);
	const haupt = [...saetze].sort((a, b) => (b.basisCent ?? 0) - (a.basisCent ?? 0))[0];
	if (new Set(saetze.map((s) => s.satzHs)).size > 1)
		hinweise.push(
			`Mehrere Steuersätze (${saetze.map((s) => `${formatSatz(s.satzHs!)} %`).join(', ')}) – übernommen ist der größte Anteil; die enthaltene Umsatzsteuer bitte prüfen.`
		);
	if (r.waehrung && r.waehrung !== 'EUR')
		hinweise.push(`Rechnung in ${r.waehrung} – Betrag bitte in Euro umrechnen.`);
	if (r.art === 'gutschrift')
		hinweise.push('Das ist eine Gutschrift (Rechnungskorrektur), keine normale Rechnung.');
	const erste = r.positionen[0]?.bezeichnung ?? '';
	const beschreibung = [
		r.nummer ? `Rechnung ${r.nummer}` : '',
		erste ? `${erste}${r.positionen.length > 1 ? ' u. a.' : ''}` : ''
	]
		.filter(Boolean)
		.join(': ');
	return {
		empfaenger: r.verkaeufer.name,
		beschreibung,
		belegdatum: r.datum ?? '',
		brutto:
			brutto === null
				? ''
				: new Intl.NumberFormat('de-DE', {
						minimumFractionDigits: 2,
						maximumFractionDigits: 2
					}).format(brutto / 100),
		steuersatz: haupt ? formatSatz(haupt.satzHs!) : '',
		hinweise
	};
}
