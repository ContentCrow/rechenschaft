/**
 * Fachlogik für Rechnungen – unabhängig von Datenbank und Oberfläche, daher gut testbar.
 * Die Darstellung (Bildschirm und PDF) entsteht ausschließlich aus `DokumentDaten`.
 */
import { formatDatum } from './datum';
import {
	formatEuro,
	parseBetragCent,
	parseMengeZt,
	parseProzentHs,
	positionGesamtCent,
	rechnungsSummen
} from './geld';
import { ersetzePlatzhalter } from './platzhalter';
import { KLEINUNTERNEHMER_HINWEIS } from './steuer';

// ------------------------------------------------------------------ Positionen

/** Rohwerte aus dem Editor (alles Text, wie eingegeben). */
export interface PositionEingabe {
	artikelId: number | null;
	artikelnummer: string;
	bezeichnung: string;
	beschreibung: string;
	menge: string;
	einheitName: string;
	einheitCode: string;
	preis: string;
	rabatt: string;
}

/** Gespeicherte Form (entspricht der Tabelle `positionen`, ohne IDs). */
export interface PositionDaten {
	pos: number;
	artikelId: number | null;
	artikelnummer: string;
	bezeichnung: string;
	beschreibung: string;
	mengeZehntausendstel: number;
	einheitName: string;
	einheitCode: string;
	einzelpreisCent: number;
	rabattHundertstel: number;
	steuersatzHundertstel: number;
	steuerkategorie: string;
	gesamtNettoCent: number;
}

export function parsePositionen(eingaben: PositionEingabe[], kleinunternehmer: boolean) {
	const fehler: Record<number, string> = {};
	const positionen: PositionDaten[] = [];
	eingaben.forEach((e, i) => {
		const leer = !e.bezeichnung.trim() && !e.beschreibung.trim() && !e.preis.trim();
		if (leer) return; // komplett leere Zeilen ignorieren
		try {
			if (!e.bezeichnung.trim()) throw new Error('Bezeichnung fehlt.');
			const menge = parseMengeZt(e.menge.trim() || '1');
			const preis = parseBetragCent(e.preis.trim() || '0');
			const rabatt = e.rabatt.trim() ? parseProzentHs(e.rabatt) : 0;
			if (rabatt < 0 || rabatt > 10000) throw new Error('Rabatt zwischen 0 und 100 %.');
			positionen.push({
				pos: positionen.length + 1,
				artikelId: e.artikelId,
				artikelnummer: e.artikelnummer.trim(),
				bezeichnung: e.bezeichnung.trim(),
				beschreibung: e.beschreibung.replace(/\s+$/, ''),
				mengeZehntausendstel: menge,
				einheitName: e.einheitName,
				einheitCode: e.einheitCode || 'H87',
				einzelpreisCent: preis,
				rabattHundertstel: rabatt,
				steuersatzHundertstel: kleinunternehmer ? 0 : 1900,
				steuerkategorie: kleinunternehmer ? 'E' : 'S',
				gesamtNettoCent: positionGesamtCent(menge, preis, rabatt)
			});
		} catch (err) {
			fehler[i] =
				`Position ${i + 1}: ${(err as Error).message.replace(/^Keine gültige Zahl/, 'Ungültige Zahl')}`;
		}
	});
	return { positionen, fehler, ok: Object.keys(fehler).length === 0 };
}

// ------------------------------------------------------------------ Dokument

export interface FirmaDaten {
	name: string;
	inhaberVorname: string;
	inhaberNachname: string;
	strasse: string;
	plz: string;
	ort: string;
	land: string;
	email: string;
	telefon: string;
	website: string;
	steuernummer: string;
	ustIdnr: string;
	bankName: string;
	iban: string;
	bic: string;
}

export interface KundeDaten {
	nummer: string;
	typ: 'firma' | 'privat';
	firmenname: string;
	namenszusatz: string;
	anrede: string;
	titel: string;
	vorname: string;
	nachname: string;
	strasse: string;
	plz: string;
	ort: string;
	land: string;
}

export interface VorlageDaten {
	kopf: { art: string; text: string; logoDateiId: number | null };
	/** Unterschrift als Bild – erscheint dort, wo im Schlusstext {unterschrift} steht. */
	unterschriftDateiId?: number | null;
	absenderzeile: string;
	fusszeile: string[];
	infofelder: { bezeichnung: string }[];
	spalten?: { nr: boolean; rabatt: boolean };
}

export interface DokumentEingabe {
	typ: 'rechnung' | 'storno' | 'angebot';
	/** Nur Angebote: Gültigkeit und Anrede (steht vor der Einleitung). */
	gueltigBis?: string | null;
	anrede?: string;
	nummer: string | null;
	titel: string;
	stornoZu?: { nummer: string; datum: string; bezahlt: boolean } | null;
	rechnungsdatum: string;
	leistungVon: string | null;
	leistungBis: string | null;
	faelligAm: string | null;
	zahlungsbedingungText: string;
	einleitung: string;
	schlusstext: string;
	infofelder: Record<string, string>;
	positionen: PositionDaten[];
	firma: FirmaDaten;
	kunde: KundeDaten | null;
	vorlage: VorlageDaten;
	kleinunternehmer: boolean;
	logoUrl?: string | null;
	unterschriftUrl?: string | null;
}

const LANDNAMEN: Record<string, string> = {
	AT: 'Österreich',
	CH: 'Schweiz',
	FR: 'Frankreich',
	NL: 'Niederlande',
	BE: 'Belgien',
	LU: 'Luxemburg',
	IT: 'Italien',
	ES: 'Spanien',
	PL: 'Polen',
	DK: 'Dänemark'
};

export function anschrift(k: KundeDaten): string[] {
	const zeilen: string[] = [];
	if (k.typ === 'firma') {
		zeilen.push(k.firmenname);
		if (k.namenszusatz) zeilen.push(k.namenszusatz);
	} else {
		if (k.anrede) zeilen.push(k.anrede);
		zeilen.push([k.titel, k.vorname, k.nachname].filter(Boolean).join(' '));
	}
	if (k.strasse) zeilen.push(k.strasse);
	zeilen.push([k.plz, k.ort].filter(Boolean).join(' '));
	if (k.land && k.land !== 'DE') zeilen.push((LANDNAMEN[k.land] ?? k.land).toUpperCase());
	return zeilen.filter((z) => z.trim() !== '');
}

export function firmenWerte(f: FirmaDaten): Record<string, string> {
	return {
		firma: f.name,
		inhaber: [f.inhaberVorname, f.inhaberNachname].filter(Boolean).join(' '),
		strasse: f.strasse,
		plz: f.plz,
		ort: f.ort,
		land: f.land === 'DE' ? 'Deutschland' : (LANDNAMEN[f.land] ?? f.land),
		email: f.email,
		telefon: f.telefon,
		website: f.website,
		steuernummer: f.steuernummer,
		ust_idnr: f.ustIdnr,
		bank: f.bankName,
		iban: f.iban,
		bic: f.bic
	};
}

/** Ersetzt Platzhalter zeilenweise; Zeilen, deren Platzhalter alle leer sind, entfallen (z. B. „Telefon: “). */
export function fuelleZeilen(vorlage: string, werte: Record<string, string>): string {
	return vorlage
		.split('\n')
		.filter((zeile) => {
			const keys = [...zeile.matchAll(/\{([a-z0-9_]+)\}/g)].map((m) => m[1]);
			return keys.length === 0 || keys.some((k) => (werte[k] ?? '').trim() !== '');
		})
		.map((zeile) => ersetzePlatzhalter(zeile, werte))
		.join('\n')
		.replace(/^[\s·\-|]+|[\s·\-|]+$/g, '');
}

export function baueDokument(d: DokumentEingabe) {
	const fw = firmenWerte(d.firma);
	const summen = rechnungsSummen(d.positionen, d.kleinunternehmer);
	const nummerAnzeige = d.nummer ?? 'Entwurf';
	const kundeName = d.kunde ? anschrift(d.kunde)[0] : '';
	const werte: Record<string, string> = {
		...fw,
		rechnung_nr: d.nummer ?? '[Nr.]',
		rechnungsdatum: formatDatum(d.rechnungsdatum),
		faelligkeit: formatDatum(d.faelligAm),
		betrag: formatEuro(summen.bruttoCent),
		kunde: kundeName,
		storno_zu_nr: d.stornoZu?.nummer ?? '',
		storno_zu_datum: formatDatum(d.stornoZu?.datum),
		angebot_nr: d.typ === 'angebot' ? (d.nummer ?? '[Nr.]') : '',
		angebotsdatum: d.typ === 'angebot' ? formatDatum(d.rechnungsdatum) : '',
		gueltig_bis: formatDatum(d.gueltigBis ?? null)
	};
	if (d.typ === 'angebot') return baueAngebot(d, werte, summen, nummerAnzeige);

	const info: [string, string][] = [
		[d.typ === 'storno' ? 'Stornorechnungs-Nr.' : 'Rechnungs-Nr.', nummerAnzeige],
		...(d.kunde?.nummer ? [['Kunden-Nr.', d.kunde.nummer] as [string, string]] : []),
		['Rechnungsdatum', formatDatum(d.rechnungsdatum)]
	];
	if (d.leistungVon && d.leistungBis && d.leistungBis !== d.leistungVon) {
		// Wortverbinder + geschütztes Leerzeichen nach dem Strich: Bricht die Zeile um, steht
		// „– 31.10.2026“ zusammen in der zweiten Zeile statt „01.10.2026 –“ mit hängendem Strich.
		// (Nur das geschützte Leerzeichen reicht nicht – nach „–“ darf sonst umbrochen werden.)
		info.push([
			'Leistungszeitraum',
			`${formatDatum(d.leistungVon)} –\u2060\u00a0${formatDatum(d.leistungBis)}`
		]);
	} else if (d.leistungVon) {
		info.push(['Leistungsdatum', formatDatum(d.leistungVon)]);
	}
	for (const f of d.vorlage.infofelder) {
		const w = d.infofelder[f.bezeichnung];
		if (w) info.push([f.bezeichnung, w]);
	}

	const hinweise: string[] = [];
	if (!d.leistungVon && d.typ === 'rechnung')
		hinweise.push(
			'Sofern nicht anders angegeben, entspricht das Liefer-/Leistungsdatum dem Rechnungsdatum.'
		);
	if (d.typ === 'rechnung' && d.zahlungsbedingungText.trim())
		hinweise.push(ersetzePlatzhalter(d.zahlungsbedingungText, werte));
	if (d.typ === 'storno' && d.stornoZu?.bezahlt)
		hinweise.push('Der bereits gezahlte Betrag wird Ihnen erstattet.');
	if (d.kleinunternehmer) hinweise.push(KLEINUNTERNEHMER_HINWEIS);

	return {
		entwurf: d.nummer === null,
		typ: d.typ,
		titel: d.titel,
		untertitel: d.typ === 'storno' && d.stornoZu ? `zur Rechnungs-Nr. ${d.stornoZu.nummer}` : '',
		kopfText: d.vorlage.kopf.text.trim() || d.firma.name,
		logoUrl: d.logoUrl ?? null,
		unterschriftUrl: d.unterschriftUrl ?? null,
		absenderzeile: fuelleZeilen(d.vorlage.absenderzeile, fw),
		empfaenger: d.kunde ? anschrift(d.kunde) : [],
		info,
		einleitung: ersetzePlatzhalter(d.einleitung, werte),
		positionen: d.positionen,
		zeigeRabatt:
			d.vorlage.spalten?.rabatt === true || d.positionen.some((p) => p.rabattHundertstel > 0),
		zeigeNr: d.vorlage.spalten?.nr === true,
		summen,
		kleinunternehmer: d.kleinunternehmer,
		hinweise,
		schlusstext: ersetzePlatzhalter(d.schlusstext, werte),
		fusszeile: d.vorlage.fusszeile.map((s) => fuelleZeilen(s, fw)),
		dateiname: `${d.typ === 'storno' ? 'Stornorechnung' : 'Rechnung'}-${nummerAnzeige}.pdf`
	};
}

/** Angebot: Angebotsdatum/-Nr./Kunden-Nr., Anrede vor der Einleitung, Gültigkeit am Ende. */
function baueAngebot(
	d: DokumentEingabe,
	werte: Record<string, string>,
	summen: ReturnType<typeof rechnungsSummen>,
	nummerAnzeige: string
) {
	const info: [string, string][] = [
		['Angebotsdatum', formatDatum(d.rechnungsdatum)],
		['Angebot Nr.', nummerAnzeige],
		...(d.kunde?.nummer ? [['Kundennummer', d.kunde.nummer] as [string, string]] : [])
	];
	for (const f of d.vorlage.infofelder) {
		const w = d.infofelder[f.bezeichnung];
		if (w) info.push([f.bezeichnung, w]);
	}
	const hinweise: string[] = [];
	if (d.kleinunternehmer) hinweise.push(KLEINUNTERNEHMER_HINWEIS);
	for (const zeile of ersetzePlatzhalter(d.zahlungsbedingungText, werte).split('\n'))
		if (zeile.trim()) hinweise.push(zeile.trim());
	if (d.gueltigBis)
		hinweise.push(`Dieses Angebot ist gültig bis zum ${formatDatum(d.gueltigBis)}.`);
	const fw = firmenWerte(d.firma);
	const einleitung = [d.anrede?.trim() ?? '', ersetzePlatzhalter(d.einleitung, werte)]
		.filter(Boolean)
		.join('\n\n');
	return {
		entwurf: d.nummer === null,
		typ: d.typ,
		titel: d.titel,
		untertitel: '',
		kopfText: d.vorlage.kopf.text.trim() || d.firma.name,
		logoUrl: d.logoUrl ?? null,
		unterschriftUrl: d.unterschriftUrl ?? null,
		absenderzeile: fuelleZeilen(d.vorlage.absenderzeile, fw),
		empfaenger: d.kunde ? anschrift(d.kunde) : [],
		info,
		einleitung,
		positionen: d.positionen,
		zeigeRabatt:
			d.vorlage.spalten?.rabatt === true || d.positionen.some((p) => p.rabattHundertstel > 0),
		zeigeNr: d.vorlage.spalten?.nr === true,
		summen,
		kleinunternehmer: d.kleinunternehmer,
		hinweise,
		schlusstext: ersetzePlatzhalter(d.schlusstext, werte),
		fusszeile: d.vorlage.fusszeile.map((s) => fuelleZeilen(s, fw)),
		dateiname: `Angebot-${nummerAnzeige}.pdf`
	};
}

export type Dokument = ReturnType<typeof baueDokument>;

// ------------------------------------------------------------------ Abschluss

/** Prüft vor dem Abschließen. Fehler blockieren, Warnungen nicht. */
export function pruefeAbschluss(d: DokumentEingabe) {
	const fehler: string[] = [];
	const warnungen: string[] = [];
	if (!d.kunde) fehler.push('Es ist kein Kunde ausgewählt.');
	else if (!d.kunde.strasse || !d.kunde.plz || !d.kunde.ort)
		fehler.push('Die Anschrift des Kunden ist unvollständig (Straße, PLZ, Ort).');
	if (d.positionen.length === 0)
		fehler.push(`${d.typ === 'angebot' ? 'Das Angebot' : 'Die Rechnung'} hat keine Positionen.`);
	if (!d.firma.name || !d.firma.strasse || !d.firma.plz || !d.firma.ort)
		fehler.push(
			'Deine eigene Anschrift ist unvollständig – bitte unter Einstellungen → Firma & Bank ergänzen.'
		);
	if (!d.firma.steuernummer && !d.firma.ustIdnr)
		warnungen.push('Es ist keine Steuernummer hinterlegt.');
	if (!d.firma.iban) warnungen.push('Es ist keine Bankverbindung hinterlegt.');
	if (d.positionen.some((p) => p.gesamtNettoCent === 0))
		warnungen.push('Mindestens eine Position hat den Betrag 0,00 €.');
	return { fehler, warnungen, ok: fehler.length === 0 };
}
