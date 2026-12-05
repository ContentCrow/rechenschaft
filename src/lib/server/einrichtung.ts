import { count, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import {
	auswahllisten,
	einheiten,
	firmen,
	nummernkreise,
	nutzer,
	steuerstatus,
	textbausteine,
	vorlagen,
	zahlungsbedingungen
} from './db/schema';
import { STANDARDTEXTE } from '#lib/domain/zahlungsbedingung.js';
import { STANDARD_AUS } from '#lib/domain/module.js';

export function istEingerichtet(db: DB): boolean {
	return (db.select({ n: count() }).from(nutzer).get()?.n ?? 0) > 0;
}

export interface EinrichtungsDaten {
	firmenname: string;
	inhaberVorname: string;
	inhaberNachname: string;
	email: string;
	/** Veraltet: Die Desktop-App hat keine Anmeldung; wird ignoriert. */
	passwort?: string;
	naechsteRechnungsnummer: number;
	naechsteKundennummer: number;
	kleinunternehmerSeit: string;
}

export const STANDARD_EINHEITEN: [string, string][] = [
	['Stk.', 'H87'],
	['Std.', 'HUR'],
	['Pauschale', 'LS'],
	['Tag', 'DAY'],
	['km', 'KMT'],
	['kg', 'KGM'],
	['m', 'MTR'],
	['m²', 'MTK'],
	['Liter', 'LTR']
];

export const STANDARD_VORLAGE = {
	kopf: { art: 'text', text: '', logoDateiId: null as number | null },
	absenderzeile: '{inhaber} · {strasse} · {plz} {ort}',
	infofelder: [] as { bezeichnung: string }[],
	spalten: { nr: false, rabatt: false },
	fusszeile: [
		'{firma}\n{inhaber}\n{strasse}\n{plz} {ort}\n{land}',
		'{inhaber}\nTelefon: {telefon}\nE-Mail: {email}\nWebseite: {website}\nSteuernummer: {steuernummer}\nUSt-IdNr.: {ust_idnr}',
		'Bankverbindung\n{bank}\nIBAN: {iban}\nBIC/Swift: {bic}'
	],
	schrift: 'Open Sans'
};

/** Legt Firma, Nutzer und alle Standardeinstellungen in einer Transaktion an. */
export async function richteEin(db: DB, d: EinrichtungsDaten) {
	if (istEingerichtet(db)) throw new Error('Bereits eingerichtet.');
	return legeFirmaMitNutzerAn(db, d, 'admin');
}

/** Weitere Firma mit eigenem Nutzer (z. B. Demo-Zugang aus dem Admin-Bereich). */
export async function legeFirmaMitNutzerAn(
	db: DB,
	d: EinrichtungsDaten,
	rolle: 'admin' | 'nutzer',
	verwaltung = false,
	/** Abgeschaltete Funktionen; Demo-Firmen zeigen alles (null). */
	deaktivierteModule: string[] | null = STANDARD_AUS
) {
	// Keine Anmeldung: Die Spalte bleibt (Schema, Übernahme), der Wert passt zu keinem Passwort
	const passwortHash = '!keine-anmeldung';
	return db.transaction((tx) => {
		const firma = tx
			.insert(firmen)
			.values({
				name: d.firmenname,
				inhaberVorname: d.inhaberVorname,
				inhaberNachname: d.inhaberNachname,
				email: d.email,
				verwaltung,
				deaktivierteModule
			})
			.returning()
			.get();
		const firmaId = firma.id;
		tx.insert(nutzer)
			.values({
				firmaId,
				name: `${d.inhaberVorname} ${d.inhaberNachname}`.trim(),
				email: d.email.toLowerCase(),
				passwortHash,
				rolle
			})
			.run();
		legeStandardsAn(tx, firmaId, d);
		return firma;
	});
}

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];

/**
 * Grundausstattung einer Firma: Steuerstatus, Nummernkreise, Einheiten, Auswahllisten,
 * Zahlungsbedingungen, Textbausteine, Vorlage. Auch für „Daten zurücksetzen“ und Demo-Firmen.
 */
export function legeStandardsAn(
	tx: Tx | DB,
	firmaId: number,
	d: Pick<
		EinrichtungsDaten,
		'naechsteRechnungsnummer' | 'naechsteKundennummer' | 'kleinunternehmerSeit'
	>
) {
	tx.insert(steuerstatus)
		.values({ firmaId, art: 'kleinunternehmer', gueltigAb: d.kleinunternehmerSeit })
		.run();
	tx.insert(nummernkreise)
		.values([
			{ firmaId, dokumenttyp: 'rechnung', stellen: 4, naechsteNr: d.naechsteRechnungsnummer },
			{ firmaId, dokumenttyp: 'kunde', stellen: 5, naechsteNr: d.naechsteKundennummer },
			{ firmaId, dokumenttyp: 'artikel', stellen: 1, naechsteNr: 1 },
			{ firmaId, dokumenttyp: 'ausgabe', stellen: 3, naechsteNr: 1 },
			{
				firmaId,
				dokumenttyp: 'angebot',
				trenner: '-',
				datumsformat: 'JJJJ',
				stellen: 3,
				naechsteNr: 1,
				jaehrlichZuruecksetzen: true
			}
		])
		.run();
	tx.insert(einheiten)
		.values(
			STANDARD_EINHEITEN.map(([name, codeUnece], i) => ({
				firmaId,
				name,
				codeUnece,
				sortierung: i
			}))
		)
		.run();
	const listen: ['anrede' | 'titel' | 'aktivitaet', string[]][] = [
		['anrede', ['Herr', 'Frau', 'Familie']],
		['titel', ['Dr.', 'Prof.', 'Prof. Dr.']],
		['aktivitaet', ['Notiz', 'Telefonat', 'Meeting', 'E-Mail']]
	];
	for (const [typ, werte] of listen) {
		tx.insert(auswahllisten)
			.values(werte.map((wert, i) => ({ firmaId, typ, wert, sortierung: i })))
			.run();
	}
	tx.insert(zahlungsbedingungen)
		.values([
			{
				firmaId,
				name: 'Rechnung 14 Tage',
				art: 'tage',
				tage: 14,
				textVorlage: STANDARDTEXTE.tage,
				istStandard: true
			},
			{
				firmaId,
				name: 'Sofort fällig',
				art: 'sofort',
				tage: 0,
				textVorlage: STANDARDTEXTE.sofort
			},
			{
				firmaId,
				name: 'Vorkasse',
				art: 'vorkasse',
				tage: 0,
				textVorlage: STANDARDTEXTE.vorkasse
			},
			{ firmaId, name: 'Keine Angabe', art: 'keine', tage: 0, textVorlage: '' }
		])
		.run();
	tx.insert(textbausteine)
		.values([
			{
				firmaId,
				dokumenttyp: 'rechnung',
				schluessel: 'einleitung',
				text: 'Vielen Dank für Ihren Auftrag. Wir berechnen Ihnen folgende Lieferung bzw. Leistung:'
			},
			{
				firmaId,
				dokumenttyp: 'rechnung',
				schluessel: 'schluss',
				text: 'Diese Rechnung wurde maschinell erstellt und ist ohne Unterschrift gültig.\nWir bedanken uns für Ihren Auftrag und freuen uns auf die weitere Zusammenarbeit.'
			},
			{
				firmaId,
				dokumenttyp: 'rechnung',
				schluessel: 'email_betreff',
				text: 'Rechnung {rechnung_nr}'
			},
			{
				firmaId,
				dokumenttyp: 'rechnung',
				schluessel: 'email_text',
				text: '{anrede},\n\nim Anhang finden Sie die Rechnung {rechnung_nr}.\n\nMit freundlichen Grüßen\n{firma}'
			},
			{
				firmaId,
				dokumenttyp: 'angebot',
				schluessel: 'einleitung',
				text: 'vielen Dank für Ihre Anfrage. Wie besprochen biete ich Ihnen hiermit die folgenden Leistungen an:'
			},
			{
				firmaId,
				dokumenttyp: 'angebot',
				schluessel: 'hinweise',
				text: 'Preisänderungen vorbehalten.\nZahlbar innerhalb von 14 Tagen nach Erhalt der Rechnung.'
			},
			{
				firmaId,
				dokumenttyp: 'angebot',
				schluessel: 'schluss',
				text: 'Freundliche Grüße\n{unterschrift}\n{inhaber}'
			},
			{
				firmaId,
				dokumenttyp: 'storno',
				schluessel: 'einleitung',
				text: 'Hiermit stornieren wir die Rechnung {storno_zu_nr} vom {storno_zu_datum}.'
			},
			{
				firmaId,
				dokumenttyp: 'storno',
				schluessel: 'email_betreff',
				text: 'Stornorechnung {rechnung_nr} zu Rechnung {storno_zu_nr}'
			}
		])
		.run();
	tx.insert(vorlagen).values({ firmaId, version: 1, konfiguration: STANDARD_VORLAGE }).run();
}

/**
 * Trennt den Admin vom Geschäftskonto: legt ein reines Admin-Konto (eigene Verwaltungs-Firma ohne
 * Geschäftsdaten) an; das bisherige Konto behält alle Daten und wird ein normales Konto.
 */
export async function trenneAdminKonto(
	db: DB,
	bisherigesKonto: number,
	admin: { name: string; email: string; passwort: string }
) {
	const email = admin.email.trim().toLowerCase();
	const vorhanden = db.select({ id: nutzer.id }).from(nutzer).where(eq(nutzer.email, email)).get();
	if (vorhanden) throw new Error('Diese E-Mail-Adresse hat schon einen Zugang.');
	await legeFirmaMitNutzerAn(
		db,
		{
			firmenname: 'Verwaltung',
			inhaberVorname: admin.name.trim() || 'Admin',
			inhaberNachname: '',
			email,
			passwort: admin.passwort,
			naechsteRechnungsnummer: 1,
			naechsteKundennummer: 1,
			kleinunternehmerSeit: new Date().toISOString().slice(0, 10)
		},
		'admin',
		true
	);
	db.update(nutzer).set({ rolle: 'nutzer' }).where(eq(nutzer.id, bisherigesKonto)).run();
}
