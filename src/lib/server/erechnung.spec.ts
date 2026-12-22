import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { erkenneERechnung, istERechnungXml, leseERechnungXml } from './erechnung';
import { ausgabeVorschlag } from '#lib/domain/erechnung.js';

// Erfundene Beispieldaten
const UBL = `<?xml version="1.0" encoding="UTF-8"?>
<ubl:Invoice xmlns:ubl="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>
  <cbc:ID>RE-2026-017</cbc:ID>
  <cbc:IssueDate>2026-10-05</cbc:IssueDate>
  <cbc:DueDate>2026-10-19</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:Note>#AAI#Danke &amp; bis bald</cbc:Note>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cbc:BuyerReference>keine</cbc:BuyerReference>
  <cac:AccountingSupplierParty><cac:Party>
    <cac:PartyName><cbc:Name>Webhost</cbc:Name></cac:PartyName>
    <cac:PostalAddress><cbc:StreetName>Serverweg 1</cbc:StreetName><cbc:CityName>Karlsruhe</cbc:CityName><cbc:PostalZone>76131</cbc:PostalZone><cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
    <cac:PartyTaxScheme><cbc:CompanyID>DE999999999</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
    <cac:PartyLegalEntity><cbc:RegistrationName>Webhost GmbH</cbc:RegistrationName></cac:PartyLegalEntity>
  </cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party>
    <cac:PostalAddress><cbc:CityName>Berlin</cbc:CityName><cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
    <cac:PartyLegalEntity><cbc:RegistrationName>Muster Design</cbc:RegistrationName></cac:PartyLegalEntity>
  </cac:Party></cac:AccountingCustomerParty>
  <cac:PaymentMeans><cbc:PaymentMeansCode>58</cbc:PaymentMeansCode><cac:PayeeFinancialAccount><cbc:ID>DE02120300000000202051</cbc:ID></cac:PayeeFinancialAccount></cac:PaymentMeans>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="EUR">20.90</cbc:TaxAmount>
    <cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">100.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">19.00</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>
    <cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">27.14</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">1.90</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>7</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="EUR">127.14</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="EUR">127.14</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">148.04</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="EUR">148.04</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="MON">12</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">100.00</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>Webhosting</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">8.3333</cbc:PriceAmount></cac:Price></cac:InvoiceLine>
  <cac:InvoiceLine><cbc:ID>2</cbc:ID><cbc:InvoicedQuantity unitCode="C62">1</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">27.14</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>Handbuch</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>7</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">27.14</cbc:PriceAmount></cac:Price></cac:InvoiceLine>
</ubl:Invoice>`;

const CII = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
  xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
  xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument><ram:ID>4711</ram:ID><ram:TypeCode>380</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">20261012</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>1</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:Name>Druckerpapier</ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>5.00</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="H87">4</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>20.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>
    <ram:ApplicableHeaderTradeAgreement>
      <ram:SellerTradeParty><ram:Name>Bürobedarf Süd KG</ram:Name><ram:PostalTradeAddress><ram:PostcodeCode>80331</ram:PostcodeCode><ram:LineOne>Papierstr. 2</ram:LineOne><ram:CityName>München</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress><ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">143/000/00000</ram:ID></ram:SpecifiedTaxRegistration><ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">DE888888888</ram:ID></ram:SpecifiedTaxRegistration></ram:SellerTradeParty>
      <ram:BuyerTradeParty><ram:Name>Muster Design</ram:Name></ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery/>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:ApplicableTradeTax><ram:CalculatedAmount>3.80</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>20.00</ram:BasisAmount><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax>
      <ram:SpecifiedTradePaymentTerms><ram:Description>14 Tage netto</ram:Description><ram:DueDateDateTime><udt:DateTimeString format="102">20261026</udt:DateTimeString></ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>20.00</ram:LineTotalAmount><ram:TaxBasisTotalAmount>20.00</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">3.80</ram:TaxTotalAmount><ram:GrandTotalAmount>23.80</ram:GrandTotalAmount><ram:DuePayableAmount>23.80</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;

describe('E-Rechnung lesen', () => {
	it('XRechnung UBL: Kopf, Parteien, Summen, Steuern, Positionen', () => {
		const r = leseERechnungXml(UBL);
		expect(r).toMatchObject({
			syntax: 'UBL',
			art: 'rechnung',
			profilName: 'XRechnung 3.0',
			nummer: 'RE-2026-017',
			datum: '2026-10-05',
			faelligAm: '2026-10-19',
			waehrung: 'EUR',
			nettoCent: 12714,
			steuerCent: 2090,
			bruttoCent: 14804,
			zahlbetragCent: 14804,
			ibans: ['DE02120300000000202051'],
			bemerkungen: ['Danke & bis bald']
		});
		expect(r.verkaeufer).toMatchObject({
			name: 'Webhost GmbH',
			plz: '76131',
			ort: 'Karlsruhe',
			ustId: 'DE999999999'
		});
		expect(r.steuern.map((s) => s.satzHs)).toEqual([1900, 700]);
		expect(r.positionen[0]).toMatchObject({
			bezeichnung: 'Webhosting',
			menge: '12',
			einheit: 'MON',
			preisCent: 833,
			nettoCent: 10000
		});
		const v = ausgabeVorschlag(r);
		expect(v).toMatchObject({
			empfaenger: 'Webhost GmbH',
			beschreibung: 'Rechnung RE-2026-017: Webhosting u. a.',
			belegdatum: '2026-10-05',
			brutto: '148,04',
			steuersatz: '19'
		});
		expect(v.hinweise.join(' ')).toMatch(/Mehrere Steuersätze \(19 %, 7 %\)/);
	});

	it('liest Zeichenreferenzen, aber nur einmal', () => {
		const mit = (name: string) =>
			leseERechnungXml(UBL.replaceAll('Webhost GmbH', name)).verkaeufer.name;
		expect(mit('M&#252;ller &#x26; S&#xF6;hne')).toBe('Müller & Söhne');
		expect(mit('A &lt;B&gt; &quot;C&quot; &apos;D&apos;')).toBe(`A <B> "C" 'D'`);
		// Doppelt maskiert: genau eine Stufe auflösen
		expect(mit('&amp;#252; &amp;lt;')).toBe('&#252; &lt;');
		// Unerlaubte Zeichen bleiben stehen, statt als Steuerzeichen im Beleg zu landen
		expect(mit('X&#0;&#x1F;&#xD800;')).toBe('X&#0;&#x1F;&#xD800;');
		expect(mit('<![CDATA[R&#38;D &amp; Co]]>')).toBe('R&#38;D &amp; Co');
	});

	it('präparierte Dateien blockieren das Programm nicht', () => {
		const n = 400_000;
		const dateien = [
			`<Invoice ${'a'.repeat(n)}></Invoice>`,
			`<Invoice x="${' a='.repeat(n)}></Invoice>`,
			// fast-xml-parser 4 brauchte dafür quadratisch viel Zeit (40.000 Leerzeichen: 1,4 s)
			`<Invoice a${' '.repeat(n)}></Invoice>`,
			`<Invoice>${'<a'.repeat(n)}`,
			`<Invoice>${'<a>'.repeat(5000)}${'</a>'.repeat(5000)}</Invoice>`,
			`<Invoice><!--${'-'.repeat(n)}</Invoice>`,
			`<Invoice><![CDATA[${']'.repeat(n)}</Invoice>`
		];
		const beginn = performance.now();
		for (const d of dateien) expect(() => leseERechnungXml(d)).toThrow(/Kein gültiges XML/);
		expect(performance.now() - beginn).toBeLessThan(5000);
	});

	it('UN/CEFACT CII (ZUGFeRD-Profil EN 16931): USt-IdNr. statt Steuernummer', () => {
		const r = leseERechnungXml(Buffer.from('\uFEFF' + CII));
		expect(r).toMatchObject({
			syntax: 'CII',
			nummer: '4711',
			datum: '2026-10-12',
			faelligAm: '2026-10-26',
			bruttoCent: 2380,
			steuerCent: 380,
			zahlungsbedingungen: '14 Tage netto'
		});
		expect(r.profilName).toMatch(/EN 16931/);
		expect(r.verkaeufer).toMatchObject({ name: 'Bürobedarf Süd KG', ustId: 'DE888888888' });
		expect(ausgabeVorschlag(r)).toMatchObject({ brutto: '23,80', steuersatz: '19' });
	});

	it('erkennt XML am Inhalt und lehnt DOCTYPE und Fremdes ab', () => {
		expect(istERechnungXml(Buffer.from(UBL))).toBe(true);
		expect(istERechnungXml(Buffer.from('<html><body>Invoice</body></html>'))).toBe(false);
		expect(istERechnungXml(Buffer.from('%PDF-1.7'))).toBe(false);
		expect(() =>
			leseERechnungXml('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><Invoice/>')
		).toThrow(/DOCTYPE/);
		expect(() => leseERechnungXml('<Bestellung/>')).toThrow(/Keine E-Rechnung/);
		expect(() => leseERechnungXml('<Invoice><ID>1</Invoice>')).toThrow(/Kein gültiges XML/);
	});

	it('ZUGFeRD/Factur-X: XML aus dem PDF-Anhang', async () => {
		const pdf = await PDFDocument.create();
		pdf.addPage();
		await pdf.attach(Buffer.from(CII), 'factur-x.xml', { mimeType: 'text/xml' });
		await pdf.attach(Buffer.from('<andere/>'), 'notiz.xml', { mimeType: 'text/xml' });
		const fund = await erkenneERechnung(Buffer.from(await pdf.save()), 'application/pdf');
		expect(fund).toMatchObject({ quelle: 'pdf', anhang: 'factur-x.xml' });
		expect(fund && 'rechnung' in fund && fund.rechnung.nummer).toBe('4711');

		const ohne = await PDFDocument.create();
		ohne.addPage();
		expect(await erkenneERechnung(Buffer.from(await ohne.save()), 'application/pdf')).toBeNull();
		expect(await erkenneERechnung(Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg')).toBeNull();
	});
});

// Offizielle Testrechnungen der KoSIT (github.com/itplr-kosit/xrechnung-testsuite), nur wenn lokal
// vorhanden: XRECHNUNG_TESTSUITE=/pfad/zur/xrechnung-testsuite npx vitest --run erechnung
const SUITE = process.env.XRECHNUNG_TESTSUITE;
const ordner = SUITE ? join(SUITE, 'src/test/business-cases') : '';
describe.skipIf(!SUITE || !existsSync(ordner))('KoSIT-Testsuite (nur lokal)', () => {
	it('liest alle Beispielrechnungen mit Nummer, Datum, Verkäufer und stimmigen Summen', () => {
		const dateien = readdirSync(ordner, { recursive: true, encoding: 'utf8' }).filter((d) =>
			d.endsWith('.xml')
		);
		expect(dateien.length).toBeGreaterThan(20);
		const probleme: string[] = [];
		for (const d of dateien) {
			const inhalt = readFileSync(join(ordner, d));
			if (!istERechnungXml(inhalt)) {
				probleme.push(`${d}: nicht erkannt`);
				continue;
			}
			const r = leseERechnungXml(inhalt);
			if (!r.nummer || !r.datum || !r.verkaeufer.name || r.bruttoCent === null)
				probleme.push(`${d}: unvollständig`);
			else if (
				r.nettoCent !== null &&
				r.steuerCent !== null &&
				r.nettoCent + r.steuerCent !== r.bruttoCent
			)
				probleme.push(`${d}: ${r.nettoCent} + ${r.steuerCent} ≠ ${r.bruttoCent}`);
		}
		expect(probleme).toEqual([]);
	});
});

it('istERechnungXml: nicht geschlossene Kommentare und Deklarationen enden ohne Schleife', () => {
	for (const s of ['  <!-- offen', '<?xml version="1.0"', '<!--a--><!--b', '', '   '])
		expect(istERechnungXml(Buffer.from(s)), s).toBe(false);
	expect(istERechnungXml(Buffer.from(`<!-- Lizenz -->\n${UBL.split('?>')[1]}`))).toBe(true);
});

// Offizielle ZUGFeRD-Beispiele (z. B. aus github.com/ZUGFeRD/mustangproject,
// library/src/test/resources/ZF252_Beispiele), nur wenn lokal vorhanden:
// ZUGFERD_BEISPIELE=/pfad/zu/ZF252_Beispiele npx vitest --run erechnung
const ZF = process.env.ZUGFERD_BEISPIELE;
describe.skipIf(!ZF || !existsSync(ZF))('ZUGFeRD-Beispiele (nur lokal)', () => {
	it('findet das eingebettete XML in den *_fx.pdf-Rechnungen', async () => {
		const pdfs = readdirSync(ZF!, { recursive: true, encoding: 'utf8' }).filter((d) =>
			/_fx\.pdf$/i.test(d)
		);
		expect(pdfs.length).toBeGreaterThan(10);
		const probleme: string[] = [];
		const profile = new Set<string>();
		for (const d of pdfs) {
			const fund = await erkenneERechnung(readFileSync(join(ZF!, d)), 'application/pdf');
			if (!fund) probleme.push(`${d}: kein XML gefunden`);
			else if ('fehler' in fund) probleme.push(`${d}: ${fund.fehler}`);
			else {
				profile.add(fund.rechnung.profilName);
				if (!fund.rechnung.nummer || !fund.rechnung.datum || fund.rechnung.bruttoCent === null)
					probleme.push(`${d}: unvollständig`);
			}
		}
		expect(probleme).toEqual([]);
		expect(profile.size).toBeGreaterThan(2);
	}, 120_000);
});
