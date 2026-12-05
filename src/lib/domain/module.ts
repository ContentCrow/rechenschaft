/**
 * Abschaltbare Funktionen. Ausgeblendet werden Menüpunkte, Reiter und Abschnitte – die Daten
 * bleiben erhalten und zählen weiter (z. B. Anlagen und Finanzierungen in der EÜR).
 */
export const MODULE = {
	zeiten: { titel: 'Zeiterfassung', text: 'Zeiten je Kunde, Monatsübersicht, Kontingente' },
	todos: { titel: 'To-dos', text: 'Kanban, Verlauf, Abrechnungs-To-dos' },
	notizen: { titel: 'Notizen', text: 'Notizverlauf je Kunde' },
	vereinbarungen: {
		titel: 'Vereinbarungen',
		text: 'Stundensatz, Rechnungsempfänger, Abrechnungsrhythmus, Kontingent'
	},
	angebote: { titel: 'Angebote', text: 'Angebote mit Gültigkeitsfrist, Umwandlung in Rechnungen' },
	erechnung: {
		titel: 'E-Rechnung ausstellen',
		text: 'Rechnungen wahlweise zusätzlich als XRechnung (XML, auch im PDF eingebettet) – für Kleinunternehmer freiwillig'
	},
	artikel: { titel: 'Artikel', text: 'Artikelstamm für Rechnungspositionen' },
	anlagen: { titel: 'Anlagen & Abschreibungen', text: 'Anlagenverzeichnis und AfA' },
	finanzierungen: { titel: 'Finanzierungen', text: 'Privateinlagen/-entnahmen, Darlehen' }
} as const;

export type Modul = keyof typeof MODULE;

/**
 * Bei einem neuen Konto (und nach „Daten zurücksetzen“) ausgeschaltet – einschalten unter
 * Einstellungen → Funktionen & Ansicht. Bestehende Konten behalten ihre Auswahl.
 */
export const STANDARD_AUS: Modul[] = [
	'zeiten',
	'todos',
	'notizen',
	'vereinbarungen',
	'erechnung',
	'artikel'
];

export const istModul = (x: unknown): x is Modul =>
	typeof x === 'string' && Object.hasOwn(MODULE, x);

/** Aktive Module aus der gespeicherten Liste der abgeschalteten. */
export function aktiveModule(deaktiviert: unknown): Record<Modul, boolean> {
	const aus = new Set(Array.isArray(deaktiviert) ? deaktiviert.filter(istModul) : []);
	return Object.fromEntries(
		(Object.keys(MODULE) as Modul[]).map((m) => [m, !aus.has(m)])
	) as Record<Modul, boolean>;
}
