/**
 * Schema des Teilimports („Importvorlage“): eine Definition für Vorlage, Anleitung und Prüfung.
 * Gedacht für den Umstieg von anderen Programmen – die Tabellen können von Hand oder von einem
 * KI-System befüllt werden. Zuordnung über fachliche Nummern, nie über interne IDs.
 */
export interface VorlageSpalte {
	name: string;
	pflicht?: boolean;
	beschreibung: string;
	beispiel: string;
}
export interface VorlageTabelle {
	name: string;
	beschreibung: string;
	schluessel: string;
	spalten: VorlageSpalte[];
	beispiele: string[][];
}

const BETRAG =
	'Betrag in Euro, Dezimalkomma oder -punkt (1234,56 oder 1234.56), ohne Währungszeichen';
const DATUM = 'Datum als TT.MM.JJJJ oder JJJJ-MM-TT';
const SATZ = 'Umsatzsteuersatz in Prozent (19, 7, 0)';
const BELEGE =
	'Optional: Pfade der Belegdateien im ZIP, mehrere mit | getrennt (z. B. belege/ausgaben/001_Netcup.pdf). Leer = Zuordnung über den Dateinamen (siehe unten).';

export const TEILIMPORT: VorlageTabelle[] = [
	{
		name: 'kunden',
		beschreibung: 'Kunden (Rechnungsempfänger)',
		schluessel: 'nummer – vorhandene Kundennummern werden übersprungen',
		spalten: [
			{ name: 'nummer', pflicht: true, beschreibung: 'Kundennummer, eindeutig', beispiel: '10001' },
			{ name: 'typ', pflicht: true, beschreibung: '„firma“ oder „privat“', beispiel: 'firma' },
			{ name: 'firmenname', beschreibung: 'Pflicht bei typ=firma', beispiel: 'Muster GmbH' },
			{ name: 'namenszusatz', beschreibung: 'z. B. Abteilung', beispiel: '' },
			{ name: 'anrede', beschreibung: 'Herr, Frau, …', beispiel: '' },
			{ name: 'titel', beschreibung: 'Dr., Prof., …', beispiel: '' },
			{ name: 'vorname', beschreibung: '', beispiel: '' },
			{ name: 'nachname', beschreibung: 'Pflicht bei typ=privat', beispiel: '' },
			{ name: 'strasse', beschreibung: 'Straße und Hausnummer', beispiel: 'Hauptstraße 1' },
			{ name: 'plz', beschreibung: 'Postleitzahl (DE: 5 Ziffern)', beispiel: '44787' },
			{ name: 'ort', beschreibung: '', beispiel: 'Bochum' },
			{ name: 'land', beschreibung: 'Ländercode mit 2 Buchstaben, Standard DE', beispiel: 'DE' },
			{ name: 'email', beschreibung: '', beispiel: 'info@example.org' },
			{ name: 'telefon', beschreibung: '', beispiel: '' },
			{ name: 'mobil', beschreibung: '', beispiel: '' },
			{ name: 'website', beschreibung: '', beispiel: '' },
			{ name: 'ust_idnr', beschreibung: 'USt-IdNr., falls vorhanden', beispiel: '' },
			{ name: 'anmerkung', beschreibung: 'interne Notiz', beispiel: '' }
		],
		beispiele: [
			[
				'10001',
				'firma',
				'Muster GmbH',
				'',
				'',
				'',
				'',
				'',
				'Hauptstraße 1',
				'44787',
				'Bochum',
				'DE',
				'info@example.org',
				'',
				'',
				'',
				'',
				''
			],
			[
				'10002',
				'privat',
				'',
				'',
				'Frau',
				'',
				'Erika',
				'Beispiel',
				'Weg 2',
				'50667',
				'Köln',
				'DE',
				'',
				'',
				'',
				'',
				'',
				''
			]
		]
	},
	{
		name: 'artikel',
		beschreibung: 'Artikel und Leistungen',
		schluessel: 'nummer – vorhandene Artikelnummern werden übersprungen',
		spalten: [
			{ name: 'nummer', pflicht: true, beschreibung: 'Artikelnummer, eindeutig', beispiel: 'A1' },
			{ name: 'bezeichnung', pflicht: true, beschreibung: '', beispiel: 'Beratung' },
			{
				name: 'beschreibung',
				beschreibung: 'Text unter der Bezeichnung auf der Rechnung',
				beispiel: ''
			},
			{ name: 'preis_netto', pflicht: true, beschreibung: BETRAG, beispiel: '80,00' },
			{ name: 'steuersatz', beschreibung: `${SATZ}, Standard 19`, beispiel: '19' },
			{
				name: 'einheit',
				beschreibung: 'Name der Einheit wie in Rechenschaft (Std., Stk., Pauschale …)',
				beispiel: 'Std.'
			},
			{ name: 'anmerkung', beschreibung: 'interne Notiz', beispiel: '' }
		],
		beispiele: [['A1', 'Beratung', '', '80,00', '19', 'Std.', '']]
	},
	{
		name: 'rechnungen',
		beschreibung:
			'Bereits geschriebene Rechnungen und Stornorechnungen (Archiv, nicht mehr änderbar)',
		schluessel:
			'nummer – vorhandene Rechnungsnummern werden übersprungen (keine doppelten Nummern)',
		spalten: [
			{
				name: 'nummer',
				pflicht: true,
				beschreibung: 'Rechnungsnummer, eindeutig',
				beispiel: '2024-001'
			},
			{ name: 'typ', beschreibung: '„rechnung“ (Standard) oder „storno“', beispiel: 'rechnung' },
			{
				name: 'storno_zu',
				beschreibung: 'bei typ=storno: Nummer der stornierten Rechnung',
				beispiel: ''
			},
			{
				name: 'kundennummer',
				pflicht: true,
				beschreibung: 'Nummer aus kunden.csv oder aus Rechenschaft',
				beispiel: '10001'
			},
			{ name: 'rechnungsdatum', pflicht: true, beschreibung: DATUM, beispiel: '15.01.2024' },
			{ name: 'leistung_von', beschreibung: DATUM, beispiel: '' },
			{ name: 'leistung_bis', beschreibung: DATUM, beispiel: '' },
			{ name: 'faellig_am', beschreibung: DATUM, beispiel: '29.01.2024' },
			{ name: 'titel', beschreibung: 'Standard „Rechnung“ bzw. „Stornorechnung“', beispiel: '' },
			{
				name: 'betrag_brutto',
				pflicht: true,
				beschreibung: `${BETRAG}; Storno negativ`,
				beispiel: '160,00'
			},
			{
				name: 'betrag_netto',
				beschreibung: `${BETRAG}; leer = wie brutto (Kleinunternehmer)`,
				beispiel: ''
			},
			{
				name: 'status',
				beschreibung: '„offen“, „bezahlt“ oder „storniert“; leer = aus zahlungen.csv ermittelt',
				beispiel: 'bezahlt'
			},
			{
				name: 'belege',
				beschreibung: `${BELEGE} Hier: das Rechnungs-PDF, bei E-Rechnungen zusätzlich die XML-Datei (XRechnung).`,
				beispiel: ''
			}
		],
		beispiele: [
			[
				'2024-001',
				'rechnung',
				'',
				'10001',
				'15.01.2024',
				'',
				'',
				'29.01.2024',
				'',
				'160,00',
				'',
				'bezahlt',
				''
			]
		]
	},
	{
		name: 'positionen',
		beschreibung: 'Optional: Positionen der Rechnungen aus rechnungen.csv',
		schluessel: 'gehört zur Rechnung mit rechnungsnummer',
		spalten: [
			{
				name: 'rechnungsnummer',
				pflicht: true,
				beschreibung: 'Nummer aus rechnungen.csv',
				beispiel: '2024-001'
			},
			{ name: 'bezeichnung', pflicht: true, beschreibung: '', beispiel: 'Beratung' },
			{ name: 'beschreibung', beschreibung: '', beispiel: '' },
			{ name: 'menge', beschreibung: 'Standard 1; Dezimalkomma erlaubt', beispiel: '2' },
			{ name: 'einheit', beschreibung: '', beispiel: 'Std.' },
			{ name: 'einzelpreis_netto', pflicht: true, beschreibung: BETRAG, beispiel: '80,00' },
			{ name: 'steuersatz', beschreibung: `${SATZ}; leer = 0`, beispiel: '0' },
			{ name: 'rabatt', beschreibung: 'Rabatt in Prozent', beispiel: '' }
		],
		beispiele: [['2024-001', 'Beratung', '', '2', 'Std.', '80,00', '0', '']]
	},
	{
		name: 'zahlungen',
		beschreibung: 'Zahlungseingänge zu Rechnungen – maßgeblich für die EÜR',
		schluessel: 'gehört zur Rechnung mit rechnungsnummer',
		spalten: [
			{
				name: 'rechnungsnummer',
				pflicht: true,
				beschreibung: 'Nummer aus rechnungen.csv',
				beispiel: '2024-001'
			},
			{
				name: 'datum',
				pflicht: true,
				beschreibung: `${DATUM} – Tag des Geldeingangs`,
				beispiel: '22.01.2024'
			},
			{ name: 'betrag', pflicht: true, beschreibung: BETRAG, beispiel: '160,00' },
			{ name: 'notiz', beschreibung: '', beispiel: '' }
		],
		beispiele: [['2024-001', '22.01.2024', '160,00', '']]
	},
	{
		name: 'ausgaben',
		beschreibung: 'Betriebsausgaben mit Belegen',
		schluessel:
			'nummer – vorhandene Beleg-Nummern werden übersprungen; ohne Nummer: Empfänger + Belegdatum + Betrag; leer = neue Nummer',
		spalten: [
			{
				name: 'nummer',
				beschreibung: 'Beleg-Nr. (z. B. 001); leer = wird vergeben',
				beispiel: '001'
			},
			{
				name: 'empfaenger',
				pflicht: true,
				beschreibung: 'Zahlungsempfänger / Lieferant',
				beispiel: 'Netcup GmbH'
			},
			{ name: 'beschreibung', beschreibung: '', beispiel: 'Webhosting 12 Monate' },
			{ name: 'belegdatum', pflicht: true, beschreibung: DATUM, beispiel: '20.09.2024' },
			{
				name: 'zahlungsdatum',
				beschreibung: `${DATUM}; leer = noch nicht bezahlt`,
				beispiel: '24.09.2024'
			},
			{ name: 'betrag_brutto', pflicht: true, beschreibung: BETRAG, beispiel: '36,27' },
			{ name: 'steuersatz', beschreibung: `${SATZ} wie auf dem Beleg; leer = 0`, beispiel: '19' },
			{ name: 'bemerkung', beschreibung: 'z. B. Zahlungsart', beispiel: 'Kreditkarte' },
			{ name: 'belege', beschreibung: BELEGE, beispiel: '' }
		],
		beispiele: [
			[
				'001',
				'Netcup GmbH',
				'Webhosting 12 Monate',
				'20.09.2024',
				'24.09.2024',
				'36,27',
				'19',
				'Kreditkarte',
				''
			]
		]
	},
	{
		name: 'anlagen',
		beschreibung: 'Anlagegüter mit Abschreibung',
		schluessel: 'bezeichnung + anschaffungsdatum + betrag_brutto – Duplikate werden übersprungen',
		spalten: [
			{ name: 'bezeichnung', pflicht: true, beschreibung: '', beispiel: 'Notebook' },
			{ name: 'anschaffungsdatum', pflicht: true, beschreibung: DATUM, beispiel: '15.10.2024' },
			{ name: 'zahlungsdatum', beschreibung: `${DATUM}; leer = wie Anschaffung`, beispiel: '' },
			{ name: 'betrag_brutto', pflicht: true, beschreibung: BETRAG, beispiel: '1190,00' },
			{ name: 'steuersatz', beschreibung: SATZ, beispiel: '19' },
			{
				name: 'methode',
				pflicht: true,
				beschreibung:
					'„linear“, „gwg“ (bis 800 € netto), „sammelposten“ (250–1.000 € netto), „digital“ (Computer/Software, 1 Jahr) oder „sofort“ (bis 250 € netto)',
				beispiel: 'digital'
			},
			{ name: 'nutzungsdauer', beschreibung: 'Jahre, nur bei methode=linear', beispiel: '' },
			{ name: 'bemerkung', beschreibung: '', beispiel: '' },
			{ name: 'belege', beschreibung: BELEGE, beispiel: '' }
		],
		beispiele: [['Notebook', '15.10.2024', '', '1190,00', '19', 'digital', '', '', '']]
	},
	{
		name: 'finanzierungen',
		beschreibung: 'Privateinlagen und -entnahmen, Darlehen, Tilgungen',
		schluessel: 'datum + art + betrag – Duplikate werden übersprungen',
		spalten: [
			{ name: 'datum', pflicht: true, beschreibung: DATUM, beispiel: '03.02.2025' },
			{
				name: 'art',
				pflicht: true,
				beschreibung: '„einlage“, „entnahme“, „darlehen“ oder „tilgung“',
				beispiel: 'entnahme'
			},
			{
				name: 'betrag',
				pflicht: true,
				beschreibung: `${BETRAG}, immer positiv`,
				beispiel: '2000,00'
			},
			{ name: 'beschreibung', beschreibung: '', beispiel: '' },
			{ name: 'belege', beschreibung: BELEGE, beispiel: '' }
		],
		beispiele: [['03.02.2025', 'entnahme', '2000,00', '', '']]
	}
];

export function anleitung(): string {
	const teile: string[] = [
		'# Rechenschaft – Importvorlage',
		'',
		'Mit dieser Vorlage übernimmst du Daten aus einem anderen Programm in eine bestehende Rechenschaft-Instanz.',
		'Fülle die CSV-Dateien aus, die du brauchst (nicht benötigte einfach leer lassen oder löschen), lege die',
		'Belege in die Ordner wie unten beschrieben, packe alles als ZIP und lade es unter',
		'**Einstellungen → Import & Export → Teilimport** hoch. Vor dem Speichern siehst du eine Vorschau.',
		'',
		'## Allgemeine Regeln',
		'',
		'- CSV mit **Semikolon** als Trennzeichen, Zeichensatz **UTF-8**, erste Zeile = Spaltennamen (nicht ändern).',
		'- Texte mit Semikolon, Zeilenumbruch oder Anführungszeichen in "doppelte Anführungszeichen" setzen.',
		'- Beträge in Euro mit Dezimalkomma oder -punkt, ohne Währungszeichen und ohne Tausendertrennzeichen.',
		'- Datum als `TT.MM.JJJJ` oder `JJJJ-MM-TT`.',
		'- Zuordnung immer über **Nummern** (Kunden-, Rechnungs-, Beleg-Nr.), nie über interne IDs.',
		'- Bereits vorhandene Einträge (gleiche Nummer) werden **übersprungen**, nicht überschrieben.',
		'- Der Ordner `beispiele/` dient nur der Anschauung und wird beim Import ignoriert.',
		'',
		'## Belege und Rechnungs-PDFs',
		'',
		'Erlaubt sind PDF, JPG und PNG. Zuordnung entweder über die Spalte `belege` (Pfad im ZIP) oder',
		'automatisch über Ordner und Dateinamen:',
		'',
		'| Ordner | Dateiname beginnt mit | Beispiel |',
		'|---|---|---|',
		'| `rechnungen/` | Rechnungsnummer, dann `_` oder `.` | `rechnungen/2024-001_Muster GmbH.pdf` |',
		'| `belege/ausgaben/` | Beleg-Nr., dann `_` oder `.` (001 = 1) | `belege/ausgaben/001_Netcup.pdf` |',
		'| `belege/anlagen/` | nur über die Spalte `belege` | `belege/anlagen/notebook.pdf` |',
		'| `belege/finanzierungen/` | nur über die Spalte `belege` | `belege/finanzierungen/auszug-2025-02.pdf` |',
		'',
		'Mehrere Dateien je Eintrag sind möglich (`001_seite1.jpg`, `001_seite2.jpg`). Nichtssagende Namen',
		'wie `image.jpg` werden beim Import nach Nummer, Empfänger und Datum umbenannt.',
		'',
		'## Hinweise zu Rechnungen',
		'',
		'- Importierte Rechnungen sind **Archivbelege**: Sie werden nicht neu erzeugt, das mitgelieferte PDF ist das Original.',
		'- Für die EÜR zählen nur Zahlungen. Fehlt `zahlungen.csv` und ist `status` = bezahlt, wird das',
		'  Rechnungsdatum als **vorläufiges** Zahlungsdatum eingetragen und markiert.',
		'- Der Rechnungsnummernkreis wird so nachgezogen, dass neue Rechnungen nicht mit importierten kollidieren.',
		''
	];
	for (const t of TEILIMPORT) {
		teile.push(
			`## ${t.name}.csv – ${t.beschreibung}`,
			'',
			`Schlüssel: ${t.schluessel}`,
			'',
			'| Spalte | Pflicht | Bedeutung | Beispiel |',
			'|---|---|---|---|'
		);
		for (const s of t.spalten)
			teile.push(
				`| \`${s.name}\` | ${s.pflicht ? 'ja' : ''} | ${s.beschreibung.replace(/\|/g, '\\|')} | ${s.beispiel} |`
			);
		teile.push('');
	}
	return teile.join('\n');
}
