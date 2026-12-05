// Ausstellen von E-Rechnungen: XRechnung 3.0 in der Syntax UN/CEFACT CII (dieselbe Syntax wie
// ZUGFeRD/Factur-X). Erzeugt wird aus den beim Abschließen eingefrorenen Daten.
//
// Kleinunternehmer (§ 19 UStG) sind von der Pflicht zur E-Rechnung dauerhaft ausgenommen
// (§ 34a UStDV) – das Ausstellen ist freiwillig. Steuerkategorie dann „E“ (steuerbefreit) mit
// Befreiungsgrund.

import type { DokumentEingabe, FirmaDaten, KundeDaten } from './rechnung';

export const XRECHNUNG_ID = 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0';
export const PEPPOL_PROZESS = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0';
export const KU_BEFREIUNG = 'Kleinunternehmer gemäß § 19 UStG';

/** Kundendaten, wie sie gespeichert sind (Snapshot enthält die ganze Zeile). */
export type KundeVoll = KundeDaten & {
	email?: string;
	leitwegId?: string;
	ustIdnr?: string;
};

export type ERechnungEingabe = Omit<DokumentEingabe, 'kunde'> & { kunde: KundeVoll | null };

const kundenName = (k: KundeVoll) =>
	k.typ === 'firma'
		? k.firmenname
		: [k.titel, k.vorname, k.nachname].filter(Boolean).join(' ') || k.firmenname;

const kontaktName = (f: FirmaDaten) =>
	[f.inhaberVorname, f.inhaberNachname].filter(Boolean).join(' ') || f.name;

/**
 * Pflichtangaben einer XRechnung, die über eine normale Rechnung hinausgehen (BR-DE-…).
 * Fehler blockieren das Abschließen als E-Rechnung; Warnungen nicht.
 */
export function pruefeERechnung(d: ERechnungEingabe) {
	const fehler: string[] = [];
	const warnungen: string[] = [];
	const f = d.firma;
	const fehltFirma: string[] = [];
	if (!f.name) fehltFirma.push('Firmenname');
	if (!f.plz || !f.ort) fehltFirma.push('PLZ und Ort');
	if (!f.email) fehltFirma.push('E-Mail');
	if (!f.telefon) fehltFirma.push('Telefon');
	if (!f.steuernummer && !f.ustIdnr) fehltFirma.push('Steuernummer oder USt-IdNr.');
	if (!f.iban) fehltFirma.push('IBAN');
	if (fehltFirma.length)
		fehler.push(`E-Rechnung: Unter Einstellungen → Firma & Bank fehlt ${fehltFirma.join(', ')}.`);
	const k = d.kunde;
	if (k) {
		const fehltKunde: string[] = [];
		if (!kundenName(k)) fehltKunde.push('Name');
		if (!k.plz || !k.ort) fehltKunde.push('PLZ und Ort');
		if (!k.email) fehltKunde.push('E-Mail (elektronische Adresse des Empfängers)');
		if (fehltKunde.length) fehler.push(`E-Rechnung: Beim Kunden fehlt ${fehltKunde.join(', ')}.`);
		if (k.typ === 'privat')
			warnungen.push(
				'E-Rechnung an Privatkunden nur mit deren Zustimmung – sonst die Option ausschalten.'
			);
	}
	const summe = d.positionen.reduce((s, p) => s + p.gesamtNettoCent, 0);
	if (summe > 0 && !d.faelligAm && !d.zahlungsbedingungText.trim())
		fehler.push('E-Rechnung: Fälligkeit oder Zahlungsbedingung fehlt.');
	return { fehler, warnungen };
}

// ------------------------------------------------------------------ XML

const esc = (s: string) =>
	s
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		// Steuerzeichen außer Tab/Zeilenumbruch sind in XML 1.0 nicht erlaubt
		// eslint-disable-next-line no-control-regex
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

/** Cent → „123.45“ */
export function betrag(cent: number): string {
	const neg = cent < 0;
	const a = Math.abs(cent);
	return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

/** Ganzzahl mit `stellen` Nachkommastellen → Dezimaltext ohne überflüssige Nullen. */
function dezimal(wert: number, stellen: number): string {
	const neg = wert < 0;
	const a = Math.abs(wert);
	const teiler = 10 ** stellen;
	const nach = String(a % teiler)
		.padStart(stellen, '0')
		.replace(/0+$/, '');
	return `${neg ? '-' : ''}${Math.floor(a / teiler)}${nach ? `.${nach}` : ''}`;
}

const datum102 = (iso: string) => iso.replaceAll('-', '');
const dt = (iso: string) =>
	`<udt:DateTimeString format="102">${datum102(iso)}</udt:DateTimeString>`;
const el = (name: string, inhalt: string | null | undefined) =>
	inhalt ? `<ram:${name}>${esc(inhalt)}</ram:${name}>` : '';

function adresse(plz: string, strasse: string, ort: string, land: string) {
	return (
		'<ram:PostalTradeAddress>' +
		el('PostcodeCode', plz) +
		el('LineOne', strasse) +
		el('CityName', ort) +
		el('CountryID', (land || 'DE').toUpperCase()) +
		'</ram:PostalTradeAddress>'
	);
}

/**
 * XRechnung 3.0 (CII) aus einer abgeschlossenen Rechnung oder Stornorechnung.
 * Stornos werden als korrigierte Rechnung (Typ 384) mit Verweis auf das Original ausgegeben.
 */
export function erzeugeXRechnung(d: ERechnungEingabe): string {
	if (!d.nummer) throw new Error('Nur abgeschlossene Rechnungen haben eine Nummer.');
	if (!d.kunde) throw new Error('Kein Kunde.');
	const f = d.firma;
	const k = d.kunde;
	const storno = d.typ === 'storno';

	// Steueraufschlüsselung je Kategorie und Satz – gerundet wie in rechnungsSummen()
	const gruppen = new Map<string, { kategorie: string; satz: number; basis: number }>();
	for (const p of d.positionen) {
		const kategorie = d.kleinunternehmer ? 'E' : p.steuerkategorie || 'S';
		const satz = d.kleinunternehmer ? 0 : p.steuersatzHundertstel;
		const key = `${kategorie}|${satz}`;
		const g = gruppen.get(key) ?? { kategorie, satz, basis: 0 };
		g.basis += p.gesamtNettoCent;
		gruppen.set(key, g);
	}
	const steuern = [...gruppen.values()].map((g) => {
		const q = (g.basis * g.satz) / 10000;
		const steuer = q < 0 ? -Math.round(-q) : Math.round(q);
		return { ...g, steuer };
	});
	const netto = d.positionen.reduce((s, p) => s + p.gesamtNettoCent, 0);
	const steuer = steuern.reduce((s, g) => s + g.steuer, 0);
	const brutto = netto + steuer;

	const zeilen = d.positionen
		.map((p, i) => {
			// Preise dürfen nicht negativ sein (BR-27): bei Storno die Menge negativ ausweisen
			const umkehren = p.einzelpreisCent < 0;
			const preis = Math.abs(p.einzelpreisCent);
			const menge = umkehren ? -p.mengeZehntausendstel : p.mengeZehntausendstel;
			// Nettopreis mit Rabatt auf 4 Nachkommastellen (Cent × 100)
			const nettoPreis = Math.round((preis * 100 * (10000 - p.rabattHundertstel)) / 10000);
			const kategorie = d.kleinunternehmer ? 'E' : p.steuerkategorie || 'S';
			const satz = d.kleinunternehmer ? 0 : p.steuersatzHundertstel;
			const brutto =
				p.rabattHundertstel > 0
					? '<ram:GrossPriceProductTradePrice>' +
						`<ram:ChargeAmount>${dezimal(preis * 100, 4)}</ram:ChargeAmount>` +
						'<ram:AppliedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>' +
						`<ram:ActualAmount>${dezimal(preis * 100 - nettoPreis, 4)}</ram:ActualAmount>` +
						'</ram:AppliedTradeAllowanceCharge></ram:GrossPriceProductTradePrice>'
					: '';
			return (
				'<ram:IncludedSupplyChainTradeLineItem>' +
				`<ram:AssociatedDocumentLineDocument><ram:LineID>${p.pos || i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>` +
				'<ram:SpecifiedTradeProduct>' +
				el('SellerAssignedID', p.artikelnummer) +
				el('Name', p.bezeichnung) +
				el('Description', p.beschreibung) +
				'</ram:SpecifiedTradeProduct>' +
				'<ram:SpecifiedLineTradeAgreement>' +
				brutto +
				`<ram:NetPriceProductTradePrice><ram:ChargeAmount>${dezimal(nettoPreis, 4)}</ram:ChargeAmount></ram:NetPriceProductTradePrice>` +
				'</ram:SpecifiedLineTradeAgreement>' +
				`<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${esc(p.einheitCode || 'H87')}">${dezimal(menge, 4)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>` +
				'<ram:SpecifiedLineTradeSettlement>' +
				`<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${kategorie}</ram:CategoryCode><ram:RateApplicablePercent>${dezimal(satz, 2)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>` +
				`<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${betrag(p.gesamtNettoCent)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>` +
				'</ram:SpecifiedLineTradeSettlement>' +
				'</ram:IncludedSupplyChainTradeLineItem>'
			);
		})
		.join('');

	const verkaeufer =
		'<ram:SellerTradeParty>' +
		// BR-CO-26: Verkäuferkennung (BT-29), Registernummer (BT-30) oder USt-IdNr. (BT-31) nötig.
		// Ohne USt-IdNr. (typisch Kleinunternehmer) dient die Steuernummer als Verkäuferkennung.
		(f.ustIdnr ? '' : el('ID', f.steuernummer)) +
		el('Name', f.name) +
		'<ram:DefinedTradeContact>' +
		el('PersonName', kontaktName(f)) +
		(f.telefon
			? `<ram:TelephoneUniversalCommunication>${el('CompleteNumber', f.telefon)}</ram:TelephoneUniversalCommunication>`
			: '') +
		(f.email
			? `<ram:EmailURIUniversalCommunication>${el('URIID', f.email)}</ram:EmailURIUniversalCommunication>`
			: '') +
		'</ram:DefinedTradeContact>' +
		adresse(f.plz, f.strasse, f.ort, f.land) +
		(f.email
			? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(f.email)}</ram:URIID></ram:URIUniversalCommunication>`
			: '') +
		(f.steuernummer
			? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${esc(f.steuernummer)}</ram:ID></ram:SpecifiedTaxRegistration>`
			: '') +
		(f.ustIdnr
			? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${esc(f.ustIdnr.replace(/\s/g, ''))}</ram:ID></ram:SpecifiedTaxRegistration>`
			: '') +
		'</ram:SellerTradeParty>';

	const kaeufer =
		'<ram:BuyerTradeParty>' +
		el('ID', k.nummer) +
		el('Name', kundenName(k)) +
		adresse(k.plz, k.strasse, k.ort, k.land) +
		(k.email
			? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(k.email)}</ram:URIID></ram:URIUniversalCommunication>`
			: '') +
		(k.ustIdnr
			? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${esc(k.ustIdnr.replace(/\s/g, ''))}</ram:ID></ram:SpecifiedTaxRegistration>`
			: '') +
		'</ram:BuyerTradeParty>';

	// Leistungsdatum: ein Tag → Lieferdatum, Zeitraum → Abrechnungszeitraum
	const leistungEinzeln = d.leistungVon && (!d.leistungBis || d.leistungBis === d.leistungVon);
	const lieferung = leistungEinzeln
		? `<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime>${dt(d.leistungVon!)}</ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>`
		: '';
	const zeitraum =
		d.leistungVon && d.leistungBis && d.leistungBis !== d.leistungVon
			? `<ram:BillingSpecifiedPeriod><ram:StartDateTime>${dt(d.leistungVon)}</ram:StartDateTime><ram:EndDateTime>${dt(d.leistungBis)}</ram:EndDateTime></ram:BillingSpecifiedPeriod>`
			: '';

	const steuerBloecke = steuern
		.map(
			(g) =>
				'<ram:ApplicableTradeTax>' +
				`<ram:CalculatedAmount>${betrag(g.steuer)}</ram:CalculatedAmount>` +
				'<ram:TypeCode>VAT</ram:TypeCode>' +
				(g.kategorie === 'E' ? el('ExemptionReason', KU_BEFREIUNG) : '') +
				`<ram:BasisAmount>${betrag(g.basis)}</ram:BasisAmount>` +
				`<ram:CategoryCode>${g.kategorie}</ram:CategoryCode>` +
				`<ram:RateApplicablePercent>${dezimal(g.satz, 2)}</ram:RateApplicablePercent>` +
				'</ram:ApplicableTradeTax>'
		)
		.join('');

	const zahlung =
		'<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode>' +
		'<ram:PayeePartyCreditorFinancialAccount>' +
		el('IBANID', f.iban.replace(/\s/g, '').toUpperCase()) +
		el('AccountName', f.name) +
		'</ram:PayeePartyCreditorFinancialAccount>' +
		(f.bic
			? `<ram:PayeeSpecifiedCreditorFinancialInstitution>${el('BICID', f.bic.replace(/\s/g, ''))}</ram:PayeeSpecifiedCreditorFinancialInstitution>`
			: '') +
		'</ram:SpecifiedTradeSettlementPaymentMeans>';

	const bedingungen =
		d.zahlungsbedingungText.trim() || d.faelligAm
			? '<ram:SpecifiedTradePaymentTerms>' +
				el('Description', d.zahlungsbedingungText.trim()) +
				(d.faelligAm ? `<ram:DueDateDateTime>${dt(d.faelligAm)}</ram:DueDateDateTime>` : '') +
				'</ram:SpecifiedTradePaymentTerms>'
			: '';

	const verweis =
		storno && d.stornoZu
			? '<ram:InvoiceReferencedDocument>' +
				el('IssuerAssignedID', d.stornoZu.nummer) +
				`<ram:FormattedIssueDateTime><qdt:DateTimeString format="102">${datum102(d.stornoZu.datum)}</qdt:DateTimeString></ram:FormattedIssueDateTime>` +
				'</ram:InvoiceReferencedDocument>'
			: '';

	const notizen = [
		d.kleinunternehmer ? 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.' : '',
		storno && d.stornoZu ? `Stornorechnung zu Rechnung ${d.stornoZu.nummer}.` : ''
	]
		.filter(Boolean)
		.map((n) => `<ram:IncludedNote>${el('Content', n)}</ram:IncludedNote>`)
		.join('');

	return (
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"' +
		' xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"' +
		' xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"' +
		' xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">' +
		'<rsm:ExchangedDocumentContext>' +
		`<ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>${PEPPOL_PROZESS}</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter>` +
		`<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${XRECHNUNG_ID}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>` +
		'</rsm:ExchangedDocumentContext>' +
		'<rsm:ExchangedDocument>' +
		el('ID', d.nummer) +
		`<ram:TypeCode>${storno ? '384' : '380'}</ram:TypeCode>` +
		`<ram:IssueDateTime>${dt(d.rechnungsdatum)}</ram:IssueDateTime>` +
		notizen +
		'</rsm:ExchangedDocument>' +
		'<rsm:SupplyChainTradeTransaction>' +
		zeilen +
		'<ram:ApplicableHeaderTradeAgreement>' +
		el('BuyerReference', k.leitwegId?.trim() || k.nummer || 'n/a') +
		verkaeufer +
		kaeufer +
		'</ram:ApplicableHeaderTradeAgreement>' +
		`<ram:ApplicableHeaderTradeDelivery>${lieferung}</ram:ApplicableHeaderTradeDelivery>` +
		'<ram:ApplicableHeaderTradeSettlement>' +
		el('PaymentReference', d.nummer) +
		'<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>' +
		zahlung +
		steuerBloecke +
		zeitraum +
		bedingungen +
		'<ram:SpecifiedTradeSettlementHeaderMonetarySummation>' +
		`<ram:LineTotalAmount>${betrag(netto)}</ram:LineTotalAmount>` +
		`<ram:TaxBasisTotalAmount>${betrag(netto)}</ram:TaxBasisTotalAmount>` +
		`<ram:TaxTotalAmount currencyID="EUR">${betrag(steuer)}</ram:TaxTotalAmount>` +
		`<ram:GrandTotalAmount>${betrag(brutto)}</ram:GrandTotalAmount>` +
		`<ram:DuePayableAmount>${betrag(brutto)}</ram:DuePayableAmount>` +
		'</ram:SpecifiedTradeSettlementHeaderMonetarySummation>' +
		verweis +
		'</ram:ApplicableHeaderTradeSettlement>' +
		'</rsm:SupplyChainTradeTransaction>' +
		'</rsm:CrossIndustryInvoice>\n'
	);
}
