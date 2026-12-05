import { and, eq } from 'drizzle-orm';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { DB } from './db/oeffnen';
import { firmen, nutzer, zahlungsbedingungen } from './db/schema';
import { legeFirmaMitNutzerAn } from './einrichtung';
import { speichereKunde } from './kunden';
import { speichereArtikel } from './artikel';
import {
	erfasseZahlung,
	erstelleEntwurf,
	holeRechnung,
	schliesseAb,
	speichereEntwurf,
	storniere
} from './rechnungen';
import { erstelleAngebot, nimmAngebotAn, schliesseAngebotAb, speichereAngebot } from './angebote';
import { speichereAusgabe } from './ausgaben';
import { speichereAnlage } from './anlagen';
import { speichereFinanzierung } from './finanzierungen';
import { speichereNotizMitTodos } from './notizen';
import { speichereZeit, validiereZeit } from './zeiten';
import { sichereXRechnung } from './xrechnung';
import { validiereKunde } from '#lib/domain/kunde.js';
import { validiereArtikel } from '#lib/domain/artikel.js';
import { validiereAusgabe } from '#lib/domain/ausgabe.js';
import { validiereAnlage } from '#lib/domain/afa.js';
import { parsePositionen, type PositionEingabe } from '#lib/domain/rechnung.js';
import { heuteIso } from '#lib/domain/datum.js';

// Demo-Zugang für den Admin-Bereich: eigene Firma mit eigenem Nutzer, gefüllt mit erfundenen,
// aber realistischen Daten (Rechnungen, Angebote, Ausgaben mit Belegen, Notizen, Zeiten …).
// Alle Namen, Adressen und Bankdaten sind ausgedacht (example.org, Beispiel-IBAN).

const KUNDEN = [
	['firma', 'Grünwerk Gartenbau GmbH', '', '', 'Lindenallee 12', '44787', 'Bochum'],
	['firma', 'Café Morgenrot', '', '', 'Marktplatz 3', '45127', 'Essen'],
	['firma', 'Yogastudio Atemraum', '', '', 'Ruhrstraße 88', '44137', 'Dortmund'],
	['firma', 'Physiopraxis am Park', '', '', 'Parkweg 5', '44866', 'Bochum'],
	['privat', '', 'Lena', 'Beispiel', 'Rosenweg 7', '44789', 'Bochum'],
	['firma', 'Kanzlei Musterrecht', '', '', 'Königsallee 40', '40212', 'Düsseldorf']
] as const;

const LEISTUNGEN = [
	['Webdesign', 'Gestaltung und Umsetzung der Startseite', 'Std.', 'HUR', '75'],
	['Fotografie', 'Produktfotos inkl. Bildbearbeitung', 'Std.', 'HUR', '65'],
	['Wartung', 'Updates, Sicherung und kleine Änderungen', 'Pauschale', 'LS', '49'],
	['Logo-Entwurf', 'Drei Entwürfe, zwei Korrekturrunden', 'Pauschale', 'LS', '450'],
	['Social-Media-Grafiken', 'Vorlagen für Beiträge und Stories', 'Stk.', 'H87', '35']
] as const;

/** Datum n Monate vor heute, Tag t im Monat (auf Monatslänge begrenzt). */
function datumVor(monate: number, tag: number) {
	const h = new Date(heuteIso());
	const d = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - monate, 1));
	const tage = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
	d.setUTCDate(Math.min(tag, tage));
	const iso = d.toISOString().slice(0, 10);
	return iso > heuteIso() ? heuteIso() : iso;
}

function plusTage(iso: string, tage: number) {
	const d = new Date(iso);
	d.setUTCDate(d.getUTCDate() + tage);
	return d.toISOString().slice(0, 10);
}

/** Einfacher Beleg als PDF (erkennbar als Demo). */
async function belegPdf(zeilen: string[]) {
	const doc = await PDFDocument.create();
	const seite = doc.addPage([420, 595]);
	const schrift = await doc.embedFont(StandardFonts.Helvetica);
	const fett = await doc.embedFont(StandardFonts.HelveticaBold);
	seite.drawText('DEMO – erfundene Daten', {
		x: 40,
		y: 560,
		size: 9,
		font: schrift,
		color: rgb(0.6, 0.1, 0.1)
	});
	zeilen.forEach((z, i) =>
		seite.drawText(z, {
			x: 40,
			y: 520 - i * 18,
			size: i === 0 ? 14 : 10,
			font: i === 0 ? fett : schrift
		})
	);
	return Buffer.from(await doc.save());
}

/** Empfangene E-Rechnung (XRechnung, CII) eines erfundenen Lieferanten. */
function eingangsXRechnung(nr: string, datum: string) {
	const d = datum.replaceAll('-', '');
	return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
<rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
<rsm:ExchangedDocument><ram:ID>${nr}</ram:ID><ram:TypeCode>380</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">${d}</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument>
<rsm:SupplyChainTradeTransaction>
<ram:IncludedSupplyChainTradeLineItem><ram:AssociatedDocumentLineDocument><ram:LineID>1</ram:LineID></ram:AssociatedDocumentLineDocument><ram:SpecifiedTradeProduct><ram:Name>Druckerpapier A4, 5 Pakete</ram:Name></ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>5.00</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement><ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="H87">5</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery><ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>25.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>
<ram:ApplicableHeaderTradeAgreement><ram:SellerTradeParty><ram:Name>Bürobedarf Beispiel KG</ram:Name><ram:PostalTradeAddress><ram:PostcodeCode>44787</ram:PostcodeCode><ram:LineOne>Papierweg 1</ram:LineOne><ram:CityName>Bochum</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress><ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">DE999999999</ram:ID></ram:SpecifiedTaxRegistration></ram:SellerTradeParty><ram:BuyerTradeParty><ram:Name>Demo Design Studio</ram:Name></ram:BuyerTradeParty></ram:ApplicableHeaderTradeAgreement>
<ram:ApplicableHeaderTradeDelivery/>
<ram:ApplicableHeaderTradeSettlement><ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode><ram:ApplicableTradeTax><ram:CalculatedAmount>4.75</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>25.00</ram:BasisAmount><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>25.00</ram:LineTotalAmount><ram:TaxBasisTotalAmount>25.00</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">4.75</ram:TaxTotalAmount><ram:GrandTotalAmount>29.75</ram:GrandTotalAmount><ram:DuePayableAmount>29.75</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation></ram:ApplicableHeaderTradeSettlement>
</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`);
}

const position = (i: number, menge: string): PositionEingabe => {
	const [bezeichnung, beschreibung, einheitName, einheitCode, preis] =
		LEISTUNGEN[i % LEISTUNGEN.length];
	return {
		artikelId: null,
		artikelnummer: '',
		bezeichnung,
		beschreibung,
		menge,
		einheitName,
		einheitCode,
		preis,
		rabatt: ''
	};
};

export interface DemoZugang {
	name: string;
	email: string;
	passwort: string;
}

/** Legt eine Demo-Firma mit Nutzer (Rolle „nutzer“) an und füllt sie. Gibt die IDs zurück. */
export async function legeDemoNutzerAn(db: DB, basis: string, z: DemoZugang) {
	const email = z.email.trim().toLowerCase();
	if (db.select({ id: nutzer.id }).from(nutzer).where(eq(nutzer.email, email)).get())
		throw new Error(`Die E-Mail ${email} ist bereits vergeben.`);
	const [vorname, ...rest] = z.name.trim().split(/\s+/);
	const seit = `${Number(heuteIso().slice(0, 4)) - 2}-01-01`;
	const firma = await legeFirmaMitNutzerAn(
		db,
		{
			firmenname: 'Demo Design Studio',
			inhaberVorname: vorname || 'Demo',
			inhaberNachname: rest.join(' ') || 'Nutzer',
			email,
			passwort: z.passwort,
			naechsteRechnungsnummer: 1,
			naechsteKundennummer: 10001,
			kleinunternehmerSeit: seit
		},
		'nutzer',
		false,
		null
	);
	const firmaId = firma.id;
	const nutzerId = db.select({ id: nutzer.id }).from(nutzer).where(eq(nutzer.email, email)).get()!
		.id;
	await fuelleMitBeispieldaten(db, basis, firmaId, nutzerId);
	return { firmaId, nutzerId };
}

/**
 * Füllt eine (leere) Firma mit erfundenen Beispieldaten: Firmenangaben, Kunden, Artikel, Rechnungen
 * mit Zahlungen und E-Rechnung, Angebote, Ausgaben mit Belegen, Anlagen, Notizen, Zeiten. Zum
 * Ausprobieren (Willkommensseite) und für Tests.
 */
export async function fuelleMitBeispieldaten(
	db: DB,
	basis: string,
	firmaId: number,
	nutzerId: number
) {
	db.update(firmen)
		.set({
			strasse: 'Musterweg 1',
			plz: '44793',
			ort: 'Bochum',
			telefon: '0234 000000',
			website: 'www.example.org',
			steuernummer: '350/000/00000',
			bankName: 'Beispielbank',
			iban: 'DE89 3704 0044 0532 0130 00',
			bic: 'COBADEFFXXX',
			// Alle Funktionen zeigen (neue Konten haben einige ausgeschaltet, z. B. E-Rechnung)
			deaktivierteModule: null
		})
		.where(eq(firmen.id, firmaId))
		.run();

	// Kunden und Artikel
	const kundenIds: number[] = [];
	KUNDEN.forEach(([typ, firmenname, vor, nach, strasse, plz, ort], i) => {
		const v = validiereKunde({
			nummer: String(10001 + i),
			typ,
			firmenname,
			vorname: vor,
			nachname: nach,
			strasse,
			plz,
			ort,
			land: 'DE',
			email: `kontakt${i + 1}@example.org`
		});
		kundenIds.push(speichereKunde(db, firmaId, null, v.werte).id);
	});
	LEISTUNGEN.slice(0, 3).forEach(([bezeichnung, beschreibung, , , preis], i) => {
		const v = validiereArtikel({
			nummer: String(i + 1),
			bezeichnung,
			beschreibung,
			preis,
			steuersatz: '0'
		});
		if (v.ok) speichereArtikel(db, firmaId, null, v.werte);
	});

	const bedingung = db
		.select({ id: zahlungsbedingungen.id })
		.from(zahlungsbedingungen)
		.where(and(eq(zahlungsbedingungen.firmaId, firmaId), eq(zahlungsbedingungen.istStandard, true)))
		.get()!.id;

	const rechnung = (
		kundeId: number,
		datum: string,
		posten: PositionEingabe[],
		eRechnung = false
	) => {
		const e = erstelleEntwurf(db, firmaId, nutzerId, kundeId);
		speichereEntwurf(db, firmaId, e.id, {
			kundeId,
			rechnungsdatum: datum,
			leistungVon: plusTage(datum, -20),
			leistungBis: plusTage(datum, -1),
			zahlungsbedingungId: bedingung,
			titel: 'Rechnung',
			einleitung: 'Vielen Dank für Ihren Auftrag. Wir berechnen Ihnen folgende Leistungen:',
			schlusstext: 'Wir bedanken uns für die gute Zusammenarbeit.',
			positionen: parsePositionen(posten, true).positionen,
			eRechnung
		});
		return e.id;
	};

	// Rechnungen über die letzten 14 Monate, chronologisch (Nummern lückenlos)
	for (let m = 13; m >= 1; m--) {
		const k = kundenIds[m % kundenIds.length];
		const datum = datumVor(m, 5 + (m % 20));
		const id = rechnung(
			k,
			datum,
			[position(m, String(2 + (m % 5))), position(m + 2, '1')],
			m === 2
		);
		schliesseAb(db, firmaId, id, nutzerId);
		if (m === 2) sichereXRechnung(db, basis, holeRechnung(db, firmaId, id)!, nutzerId);
		const r = holeRechnung(db, firmaId, id)!;
		if (m === 6) {
			storniere(db, firmaId, id, 'Doppelt gestellt (Demo)', nutzerId);
			continue;
		}
		if (m > 1)
			erfasseZahlung(
				db,
				firmaId,
				id,
				{ datum: plusTage(datum, 9), betragCent: r.summeBruttoCent, notiz: '' },
				nutzerId
			);
	}
	// ein Entwurf
	rechnung(kundenIds[0], heuteIso(), [position(0, '3')]);

	// Angebote: eines offen, eines angenommen (mit Rechnungsentwurf)
	for (const [i, annehmen] of [
		[2, false],
		[3, true]
	] as const) {
		const a = erstelleAngebot(db, firmaId, kundenIds[i]);
		const datum = datumVor(1, 10);
		speichereAngebot(db, firmaId, a.id, {
			kundeId: kundenIds[i],
			angebotsdatum: datum,
			gueltigBis: plusTage(datum, 30),
			titel: 'Angebot',
			anrede: 'Guten Tag,',
			einleitung: 'wie besprochen biete ich Ihnen folgende Leistungen an:',
			zahlungstext: 'Zahlbar innerhalb von 14 Tagen nach Erhalt der Rechnung.',
			schlusstext: 'Freundliche Grüße\n{inhaber}',
			positionen: parsePositionen([position(i, '8'), position(i + 1, '1')], true).positionen
		});
		schliesseAngebotAb(db, firmaId, a.id);
		if (annehmen)
			nimmAngebotAn(db, firmaId, nutzerId, a.id, { datum: plusTage(datum, 5), rechnung: 'neu' });
	}

	// Ausgaben mit Belegen
	const ausgaben: [string, string, string, string, number][] = [
		['Webhosting Beispiel', 'Webhosting 12 Monate', '71,40', '19', 11],
		['Software Abo Beispiel', 'Bildbearbeitung, Monatsabo', '23,79', '19', 8],
		['Bürobedarf Beispiel KG', 'Druckerpapier', '29,75', '19', 5],
		['Bahn Beispiel', 'Fahrt zum Kunden', '42,90', '7', 4],
		['Telefon Beispiel', 'Mobilfunk', '19,99', '19', 2],
		['Fachverlag Beispiel', 'Fachbuch Typografie', '39,00', '7', 1]
	];
	for (const [i, [empfaenger, beschreibung, brutto, satz, m]] of ausgaben.entries()) {
		const datum = datumVor(m, 3 + i);
		const v = validiereAusgabe({
			nummer: String(i + 1).padStart(3, '0'),
			empfaenger,
			beschreibung,
			belegdatum: datum,
			bezahlt: 'on',
			zahlungsdatum: plusTage(datum, 2),
			brutto,
			steuersatz: satz
		});
		const beleg = empfaenger.startsWith('Bürobedarf')
			? { name: `RE-${1000 + i}.xml`, inhalt: eingangsXRechnung(`RE-${1000 + i}`, datum) }
			: {
					name: `Beleg-${i + 1}.pdf`,
					inhalt: await belegPdf([
						empfaenger,
						beschreibung,
						`Datum: ${datum}`,
						`Betrag: ${brutto} €`
					])
				};
		speichereAusgabe(db, basis, firmaId, null, v.werte, [beleg], nutzerId);
	}

	// Anlage mit Beleg und Finanzierungen
	const nb = datumVor(10, 15);
	speichereAnlage(
		db,
		basis,
		firmaId,
		null,
		validiereAnlage({
			bezeichnung: 'Notebook (Demo)',
			anschaffungsdatum: nb,
			brutto: '1.299,00',
			steuersatz: '19',
			methode: 'digital',
			nutzungsdauer: '1'
		}).werte,
		[
			{
				name: 'Notebook.pdf',
				inhalt: await belegPdf([
					'Elektronik Beispiel',
					'Notebook',
					`Datum: ${nb}`,
					'Betrag: 1.299,00 €'
				])
			}
		],
		nutzerId
	);
	speichereFinanzierung(
		db,
		basis,
		firmaId,
		null,
		{
			datum: datumVor(12, 2),
			art: 'einlage',
			betragCent: 200000,
			beschreibung: 'Startkapital (Demo)'
		},
		[],
		nutzerId
	);
	speichereFinanzierung(
		db,
		basis,
		firmaId,
		null,
		{
			datum: datumVor(3, 28),
			art: 'entnahme',
			betragCent: 80000,
			beschreibung: 'Privatentnahme (Demo)'
		},
		[],
		nutzerId
	);

	// Notizen mit To-dos und Zeiten
	speichereNotizMitTodos(
		db,
		firmaId,
		null,
		{
			kundeId: kundenIds[0],
			datum: datumVor(0, 2),
			text: 'Telefonat: Relaunch der Website im Frühjahr, **Budget** steht noch nicht fest.'
		},
		[{ titel: 'Angebot für Relaunch schicken', faelligAm: plusTage(heuteIso(), 3), farbe: null }]
	);
	speichereNotizMitTodos(
		db,
		firmaId,
		null,
		{
			kundeId: kundenIds[2],
			datum: datumVor(1, 18),
			text: 'Fotos für den neuen Kursplan besprochen.\n- Termin vor Ort\n- Bildauswahl bis Monatsende'
		},
		[
			{ titel: 'Fototermin vereinbaren', faelligAm: plusTage(heuteIso(), -2), farbe: null },
			{ titel: 'Bildauswahl schicken', faelligAm: null, farbe: null }
		]
	);
	speichereNotizMitTodos(
		db,
		firmaId,
		null,
		{
			kundeId: kundenIds[3],
			datum: datumVor(2, 9),
			text: 'Wartungsvertrag verlängert (monatlich).'
		},
		[]
	);
	for (let i = 0; i < 5; i++) {
		const v = validiereZeit({
			datum: datumVor(0, 1 + i * 2),
			zeit: `${1 + (i % 3)}:30`,
			kundeId: String(kundenIds[i % 3]),
			beschreibung: [
				'Abstimmung per Video',
				'Entwürfe überarbeitet',
				'Bildbearbeitung',
				'Updates eingespielt',
				'Texte eingepflegt'
			][i]
		});
		if (v.ok) speichereZeit(db, firmaId, null, v.werte);
	}
}
