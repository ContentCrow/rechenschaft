import { XMLParser } from 'fast-xml-parser';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFJS_SICHER } from './pdfText';
import {
	profilName,
	type ERechnung,
	type ERechnungFund,
	type ERechnungPartei,
	type ERechnungPosition,
	type ERechnungSteuer
} from '#lib/domain/erechnung.js';

// Liest XRechnung (UBL und UN/CEFACT CII) sowie ZUGFeRD/Factur-X (CII-XML eingebettet im PDF).
// Es wird nichts verändert und nichts gegen das Schema geprüft – nur gelesen.

/** Elemente, die mehrfach vorkommen können – immer als Liste lesen. */
const LISTEN = new Set([
	'InvoiceLine',
	'CreditNoteLine',
	'TaxTotal',
	'TaxSubtotal',
	'Note',
	'PaymentMeans',
	'PaymentTerms',
	'PartyTaxScheme',
	'IncludedSupplyChainTradeLineItem',
	'ApplicableTradeTax',
	'IncludedNote',
	'SpecifiedTradeSettlementPaymentMeans',
	'SpecifiedTradePaymentTerms',
	'SpecifiedTaxRegistration',
	'TaxTotalAmount'
]);

const XML_NAMEN: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
/** Zeichen, die XML 1.0 erlaubt (ohne Steuerzeichen und Ersatzzeichen-Hälften) */
const xmlZeichen = (n: number) =>
	n === 9 || n === 10 || n === 13 || (n >= 0x20 && n <= 0xd7ff) || (n >= 0xe000 && n <= 0x10ffff);

/**
 * Entitäten in einem Durchgang lesen: die fünf aus XML und Zeichenreferenzen (&#228; und &#xE4;).
 * Der Parser liest Zeichenreferenzen von sich aus nicht, dann stünde „M&#252;ller“ im Beleg.
 * Eigene Entitäten gibt es nicht, weil DOCTYPE abgelehnt wird.
 */
const leseEntitaeten = (text: string) =>
	text.includes('&')
		? text.replace(
				/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(lt|gt|amp|quot|apos));/gi,
				(alles, dez, hex, name) => {
					if (name) return XML_NAMEN[name] ?? alles;
					const n = dez ? Number(dez) : parseInt(hex, 16);
					return xmlZeichen(n) ? String.fromCodePoint(n) : alles;
				}
			)
		: text;

const parser = new XMLParser({
	ignoreAttributes: false,
	attributeNamePrefix: '@',
	removeNSPrefix: true,
	parseTagValue: false,
	parseAttributeValue: false,
	trimValues: true,
	processEntities: true,
	entityDecoder: {
		decode: leseEntitaeten,
		reset: () => {},
		setXmlVersion: () => {},
		addInputEntities: () => {},
		setExternalEntities: () => {}
	},
	isArray: (name) => LISTEN.has(name)
});

type Knoten = Record<string, unknown> | undefined;

/** Kindknoten über einen Pfad (bei Listen jeweils das erste Element). */
function k(x: unknown, ...pfad: string[]): Knoten {
	let n: unknown = x;
	for (const p of pfad) {
		if (Array.isArray(n)) n = n[0];
		if (!n || typeof n !== 'object') return undefined;
		n = (n as Record<string, unknown>)[p];
	}
	if (Array.isArray(n)) n = n[0];
	return n && typeof n === 'object' ? (n as Record<string, unknown>) : (n as Knoten);
}

/** Text eines Knotens (auch wenn er Attribute hat). */
function t(x: unknown, ...pfad: string[]): string {
	let n: unknown = x;
	for (const p of pfad) {
		if (Array.isArray(n)) n = n[0];
		if (!n || typeof n !== 'object') return '';
		n = (n as Record<string, unknown>)[p];
	}
	if (Array.isArray(n)) n = n[0];
	if (n === undefined || n === null) return '';
	if (typeof n === 'object') return String((n as Record<string, unknown>)['#text'] ?? '').trim();
	return String(n).trim();
}

function liste(x: unknown, ...pfad: string[]): unknown[] {
	let n: unknown = x;
	for (const p of pfad) {
		if (Array.isArray(n)) n = n[0];
		if (!n || typeof n !== 'object') return [];
		n = (n as Record<string, unknown>)[p];
	}
	return n === undefined || n === null ? [] : Array.isArray(n) ? n : [n];
}

function cent(s: string): number | null {
	if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
	return Math.round(Number(s) * 100);
}

function satzHs(s: string): number | null {
	if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
	return Math.round(Number(s) * 100);
}

/** UBL: JJJJ-MM-TT; CII: DateTimeString mit Format 102 (JJJJMMTT). */
function isoDatum(s: string): string | null {
	if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
	const m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
	return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

// ------------------------------------------------------------------ UBL

function ublPartei(p: unknown): ERechnungPartei {
	const steuer = liste(p, 'PartyTaxScheme').find((s) => t(s, 'TaxScheme', 'ID') === 'VAT');
	return {
		name: t(p, 'PartyLegalEntity', 'RegistrationName') || t(p, 'PartyName', 'Name'),
		strasse: [t(p, 'PostalAddress', 'StreetName'), t(p, 'PostalAddress', 'AdditionalStreetName')]
			.filter(Boolean)
			.join(', '),
		plz: t(p, 'PostalAddress', 'PostalZone'),
		ort: t(p, 'PostalAddress', 'CityName'),
		land: t(p, 'PostalAddress', 'Country', 'IdentificationCode'),
		ustId: steuer ? t(steuer, 'CompanyID') : '',
		email: t(p, 'Contact', 'ElectronicMail') || t(p, 'EndpointID')
	};
}

function ausUbl(root: Record<string, unknown>, gutschrift: boolean): ERechnung {
	const steuern: ERechnungSteuer[] = liste(root, 'TaxTotal').flatMap((tt) =>
		liste(tt, 'TaxSubtotal').map((s) => ({
			satzHs: satzHs(t(s, 'TaxCategory', 'Percent')),
			kategorie: t(s, 'TaxCategory', 'ID'),
			basisCent: cent(t(s, 'TaxableAmount')),
			betragCent: cent(t(s, 'TaxAmount'))
		}))
	);
	const waehrung = t(root, 'DocumentCurrencyCode');
	// Mehrere TaxTotal möglich (zweite in Steuerwährung) – die in Rechnungswährung nehmen
	const steuerGesamt =
		liste(root, 'TaxTotal').find((tt) => {
			const a = k(tt, 'TaxAmount');
			return !a || !a['@currencyID'] || a['@currencyID'] === waehrung;
		}) ?? liste(root, 'TaxTotal')[0];
	const zeilen = liste(root, gutschrift ? 'CreditNoteLine' : 'InvoiceLine');
	const positionen: ERechnungPosition[] = zeilen.map((z) => {
		const menge = k(z, gutschrift ? 'CreditedQuantity' : 'InvoicedQuantity');
		return {
			nr: t(z, 'ID'),
			bezeichnung: t(z, 'Item', 'Name'),
			beschreibung: t(z, 'Item', 'Description'),
			menge: t(z, gutschrift ? 'CreditedQuantity' : 'InvoicedQuantity'),
			einheit: String(menge?.['@unitCode'] ?? ''),
			preisCent: cent(t(z, 'Price', 'PriceAmount')),
			nettoCent: cent(t(z, 'LineExtensionAmount')),
			satzHs: satzHs(t(z, 'Item', 'ClassifiedTaxCategory', 'Percent'))
		};
	});
	const profil = t(root, 'CustomizationID');
	return {
		syntax: 'UBL',
		art: gutschrift ? 'gutschrift' : 'rechnung',
		typCode: t(root, gutschrift ? 'CreditNoteTypeCode' : 'InvoiceTypeCode'),
		profil,
		profilName: profilName(profil),
		nummer: t(root, 'ID'),
		datum: isoDatum(t(root, 'IssueDate')),
		faelligAm: isoDatum(t(root, 'DueDate') || t(root, 'PaymentMeans', 'PaymentDueDate')),
		leistungVon: isoDatum(t(root, 'InvoicePeriod', 'StartDate')),
		leistungBis: isoDatum(t(root, 'InvoicePeriod', 'EndDate')),
		waehrung,
		kaeuferReferenz: t(root, 'BuyerReference'),
		verkaeufer: ublPartei(k(root, 'AccountingSupplierParty', 'Party')),
		kaeufer: ublPartei(k(root, 'AccountingCustomerParty', 'Party')),
		ibans: liste(root, 'PaymentMeans')
			.map((p) => t(p, 'PayeeFinancialAccount', 'ID'))
			.filter(Boolean),
		zahlungsbedingungen: liste(root, 'PaymentTerms')
			.map((p) => t(p, 'Note'))
			.filter(Boolean)
			.join('\n'),
		bemerkungen: liste(root, 'Note')
			.map((n) => t({ n }, 'n').replace(/^#\w+#/, ''))
			.filter(Boolean),
		nettoCent: cent(t(root, 'LegalMonetaryTotal', 'TaxExclusiveAmount')),
		steuerCent: cent(t(steuerGesamt, 'TaxAmount')),
		bruttoCent: cent(t(root, 'LegalMonetaryTotal', 'TaxInclusiveAmount')),
		vorauszahlungCent: cent(t(root, 'LegalMonetaryTotal', 'PrepaidAmount')),
		zahlbetragCent: cent(t(root, 'LegalMonetaryTotal', 'PayableAmount')),
		steuern,
		positionen,
		hinweise: []
	};
}

// ------------------------------------------------------------------ CII

function ciiDatum(x: unknown, ...pfad: string[]): string | null {
	return isoDatum(t(x, ...pfad, 'DateTimeString'));
}

function ciiPartei(p: unknown): ERechnungPartei {
	const ust = liste(p, 'SpecifiedTaxRegistration').find((r) => k(r, 'ID')?.['@schemeID'] === 'VA');
	return {
		name: t(p, 'Name'),
		strasse: [
			t(p, 'PostalTradeAddress', 'LineOne'),
			t(p, 'PostalTradeAddress', 'LineTwo'),
			t(p, 'PostalTradeAddress', 'LineThree')
		]
			.filter(Boolean)
			.join(', '),
		plz: t(p, 'PostalTradeAddress', 'PostcodeCode'),
		ort: t(p, 'PostalTradeAddress', 'CityName'),
		land: t(p, 'PostalTradeAddress', 'CountryID'),
		ustId: ust ? t(ust, 'ID') : '',
		email:
			t(p, 'URIUniversalCommunication', 'URIID') ||
			t(p, 'DefinedTradeContact', 'EmailURIUniversalCommunication', 'URIID')
	};
}

function ausCii(root: Record<string, unknown>): ERechnung {
	const dok = k(root, 'ExchangedDocument');
	const tx = k(root, 'SupplyChainTradeTransaction');
	const vereinbarung = k(tx, 'ApplicableHeaderTradeAgreement');
	const abrechnung = k(tx, 'ApplicableHeaderTradeSettlement');
	const summen = k(abrechnung, 'SpecifiedTradeSettlementHeaderMonetarySummation');
	const waehrung = t(abrechnung, 'InvoiceCurrencyCode');
	// TaxTotalAmount kann zweimal vorkommen (Rechnungs- und Steuerwährung)
	const steuerBetrag =
		liste(summen, 'TaxTotalAmount').find(
			(a) =>
				!a || typeof a !== 'object' || (a as Record<string, unknown>)['@currencyID'] === waehrung
		) ?? liste(summen, 'TaxTotalAmount')[0];
	const typCode = t(dok, 'TypeCode');
	const profil = t(
		root,
		'ExchangedDocumentContext',
		'GuidelineSpecifiedDocumentContextParameter',
		'ID'
	);
	const positionen: ERechnungPosition[] = liste(tx, 'IncludedSupplyChainTradeLineItem').map((z) => {
		const menge = k(z, 'SpecifiedLineTradeDelivery', 'BilledQuantity');
		return {
			nr: t(z, 'AssociatedDocumentLineDocument', 'LineID'),
			bezeichnung: t(z, 'SpecifiedTradeProduct', 'Name'),
			beschreibung: t(z, 'SpecifiedTradeProduct', 'Description'),
			menge: t(z, 'SpecifiedLineTradeDelivery', 'BilledQuantity'),
			einheit: String(menge?.['@unitCode'] ?? ''),
			preisCent: cent(
				t(z, 'SpecifiedLineTradeAgreement', 'NetPriceProductTradePrice', 'ChargeAmount')
			),
			nettoCent: cent(
				t(
					z,
					'SpecifiedLineTradeSettlement',
					'SpecifiedTradeSettlementLineMonetarySummation',
					'LineTotalAmount'
				)
			),
			satzHs: satzHs(
				t(z, 'SpecifiedLineTradeSettlement', 'ApplicableTradeTax', 'RateApplicablePercent')
			)
		};
	});
	const hinweise: string[] = [];
	const name = profilName(profil);
	if (/MINIMUM|BASIC WL/.test(name))
		hinweise.push(
			`Profil ${name.replace('ZUGFeRD/Factur-X ', '')}: enthält keine Rechnungspositionen und gilt nach meinem Kenntnisstand nicht als E-Rechnung im Sinne des UStG – maßgeblich ist dann das PDF.`
		);
	return {
		syntax: 'CII',
		art: typCode === '381' ? 'gutschrift' : 'rechnung',
		typCode,
		profil,
		profilName: name,
		nummer: t(dok, 'ID'),
		datum: ciiDatum(dok, 'IssueDateTime'),
		faelligAm: ciiDatum(abrechnung, 'SpecifiedTradePaymentTerms', 'DueDateDateTime'),
		leistungVon: ciiDatum(abrechnung, 'BillingSpecifiedPeriod', 'StartDateTime'),
		leistungBis: ciiDatum(abrechnung, 'BillingSpecifiedPeriod', 'EndDateTime'),
		waehrung,
		kaeuferReferenz: t(vereinbarung, 'BuyerReference'),
		verkaeufer: ciiPartei(k(vereinbarung, 'SellerTradeParty')),
		kaeufer: ciiPartei(k(vereinbarung, 'BuyerTradeParty')),
		ibans: liste(abrechnung, 'SpecifiedTradeSettlementPaymentMeans')
			.map((p) => t(p, 'PayeePartyCreditorFinancialAccount', 'IBANID'))
			.filter(Boolean),
		zahlungsbedingungen: liste(abrechnung, 'SpecifiedTradePaymentTerms')
			.map((p) => t(p, 'Description'))
			.filter(Boolean)
			.join('\n'),
		bemerkungen: liste(dok, 'IncludedNote')
			.map((n) => t(n, 'Content'))
			.filter(Boolean),
		nettoCent: cent(t(summen, 'TaxBasisTotalAmount')),
		steuerCent: cent(t({ a: steuerBetrag }, 'a')),
		bruttoCent: cent(t(summen, 'GrandTotalAmount')),
		vorauszahlungCent: cent(t(summen, 'TotalPrepaidAmount')),
		zahlbetragCent: cent(t(summen, 'DuePayableAmount')),
		steuern: liste(abrechnung, 'ApplicableTradeTax').map((s) => ({
			satzHs: satzHs(t(s, 'RateApplicablePercent')),
			kategorie: t(s, 'CategoryCode'),
			basisCent: cent(t(s, 'BasisAmount')),
			betragCent: cent(t(s, 'CalculatedAmount'))
		})),
		positionen,
		hinweise
	};
}

// ------------------------------------------------------------------ Erkennung

/** Schnelle Prüfung am Dateianfang: XML-Dokument mit Rechnungs-Wurzelelement? */
export function istERechnungXml(inhalt: Buffer): boolean {
	const s = inhalt.subarray(0, 256 * 1024).toString('utf8');
	let i = s.charCodeAt(0) === 0xfeff ? 1 : 0;
	// XML-Deklaration, Kommentare (z. B. lange Lizenztexte) und Leerraum überspringen
	for (;;) {
		while (i < s.length && /\s/.test(s[i])) i++;
		const ende = s.startsWith('<?', i) ? '?>' : s.startsWith('<!--', i) ? '-->' : null;
		if (!ende) break;
		const j = s.indexOf(ende, i);
		if (j < 0) return false; // nicht geschlossen
		i = j + ende.length;
	}
	return /^<(?:[\w.-]+:)?(Invoice|CreditNote|CrossIndustryInvoice|CrossIndustryDocument)[\s>/]/.test(
		s.slice(i, i + 200)
	);
}

/** Liest eine E-Rechnung aus XML. Wirft bei ungültigem oder unbekanntem Inhalt. */
export function leseERechnungXml(inhalt: Buffer | string): ERechnung {
	const text = (typeof inhalt === 'string' ? inhalt : inhalt.toString('utf8')).replace(
		/^\uFEFF/,
		''
	);
	// Keine DTDs: verhindert Entity-Tricks (XXE, „Billion Laughs“)
	if (/<!DOCTYPE/i.test(text))
		throw new Error('XML mit DOCTYPE wird aus Sicherheitsgründen nicht gelesen.');
	let doc: Record<string, unknown>;
	try {
		doc = parser.parse(text, true) as Record<string, unknown>;
	} catch (e) {
		throw new Error(`Kein gültiges XML: ${(e as Error).message}`, { cause: e });
	}
	if (doc.Invoice) return ausUbl(doc.Invoice as Record<string, unknown>, false);
	if (doc.CreditNote) return ausUbl(doc.CreditNote as Record<string, unknown>, true);
	if (doc.CrossIndustryInvoice) return ausCii(doc.CrossIndustryInvoice as Record<string, unknown>);
	if (doc.CrossIndustryDocument)
		throw new Error('ZUGFeRD 1.0 wird nicht unterstützt (veraltet seit 2019).');
	throw new Error('Keine E-Rechnung (weder UBL noch UN/CEFACT CII).');
}

/** Bekannte Namen des eingebetteten XML in ZUGFeRD/Factur-X-PDFs, bevorzugte zuerst. */
const ANHANG_NAMEN = ['factur-x.xml', 'zugferd-invoice.xml', 'xrechnung.xml'];

/** Eingebettete XML-Anhänge eines PDFs (Name → Inhalt). */
async function pdfAnhaenge(inhalt: Buffer): Promise<{ name: string; inhalt: Buffer }[]> {
	const doc = await getDocument({
		data: new Uint8Array(inhalt),
		...PDFJS_SICHER
	}).promise;
	try {
		const anhaenge = ((await doc.getAttachments()) ?? {}) as Record<
			string,
			{ filename: string; content: Uint8Array }
		>;
		return Object.values(anhaenge)
			.filter((a) => /\.xml$/i.test(a.filename))
			.map((a) => ({ name: a.filename, inhalt: Buffer.from(a.content) }))
			.sort((a, b) => rang(a.name) - rang(b.name) || a.name.localeCompare(b.name));
	} finally {
		await doc.destroy();
	}
}

const rang = (name: string) => {
	const i = ANHANG_NAMEN.indexOf(name.toLowerCase());
	return i < 0 ? 99 : i;
};

/**
 * Erkennt eine E-Rechnung in einer Datei: reines XML (XRechnung) oder PDF mit eingebettetem XML
 * (ZUGFeRD/Factur-X). null = keine E-Rechnung (z. B. normales PDF oder Foto).
 */
export async function erkenneERechnung(
	inhalt: Buffer,
	mime: string
): Promise<ERechnungFund | null> {
	if (mime === 'application/xml' || istERechnungXml(inhalt)) {
		try {
			return { quelle: 'xml', anhang: null, rechnung: leseERechnungXml(inhalt) };
		} catch (e) {
			return { quelle: 'xml', anhang: null, fehler: (e as Error).message };
		}
	}
	if (mime !== 'application/pdf') return null;
	let anhaenge: { name: string; inhalt: Buffer }[];
	try {
		anhaenge = await pdfAnhaenge(inhalt);
	} catch {
		return null; // PDF nicht lesbar – dann eben keine E-Rechnung
	}
	let letzterFehler: { name: string; fehler: string } | null = null;
	for (const a of anhaenge) {
		if (!istERechnungXml(a.inhalt)) continue;
		try {
			return { quelle: 'pdf', anhang: a.name, rechnung: leseERechnungXml(a.inhalt) };
		} catch (e) {
			letzterFehler = { name: a.name, fehler: (e as Error).message };
		}
	}
	return letzterFehler
		? { quelle: 'pdf', anhang: letzterFehler.name, fehler: letzterFehler.fehler }
		: null;
}
