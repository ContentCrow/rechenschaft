/**
 * Ein-/ausblendbare Spalten der Tabellen (Einstellungen → Funktionen & Ansicht). `index` ist
 * die Position der Spalte in der Tabellenzeile (1 = erste Zelle, meist die Auswahl-Checkbox).
 * Pflichtspalten (Nummer/Name) fehlen hier bewusst. Die Kachelansicht auf dem Handy bleibt gleich.
 */
export const TABELLEN = {
	rechnungen: {
		titel: 'Rechnungen',
		spalten: [
			{ key: 'status', label: 'Status', index: 3 },
			{ key: 'kunde', label: 'Kunde', index: 4 },
			{ key: 'rechnungsdatum', label: 'Rechnungsdatum', index: 5 },
			{ key: 'faellig', label: 'Fällig', index: 6 },
			{ key: 'zahlungsdatum', label: 'Zahlungsdatum', index: 7 },
			{ key: 'betrag', label: 'Betrag', index: 8 },
			{ key: 'offen', label: 'Offen', index: 9 }
		]
	},
	angebote: {
		titel: 'Angebote',
		spalten: [
			{ key: 'status', label: 'Status', index: 2 },
			{ key: 'kunde', label: 'Kunde', index: 3 },
			{ key: 'angebotsdatum', label: 'Angebotsdatum', index: 4 },
			{ key: 'gueltig', label: 'Gültig bis', index: 5 },
			{ key: 'rechnung', label: 'Rechnung', index: 6 },
			{ key: 'betrag', label: 'Betrag', index: 7 }
		]
	},
	kunden: {
		titel: 'Kunden',
		spalten: [
			{ key: 'typ', label: 'Firma/Privat', index: 3 },
			{ key: 'strasse', label: 'Straße', index: 5 },
			{ key: 'plz', label: 'PLZ', index: 6 },
			{ key: 'ort', label: 'Ort', index: 7 },
			{ key: 'email', label: 'E-Mail', index: 8 },
			{ key: 'telefon', label: 'Telefon', index: 9 }
		]
	},
	artikel: {
		titel: 'Artikel',
		spalten: [
			{ key: 'einheit', label: 'Einheit', index: 4 },
			{ key: 'preis', label: 'Preis / Netto', index: 5 },
			{ key: 'brutto', label: 'Brutto', index: 6 }
		]
	},
	ausgaben: {
		titel: 'Ausgaben',
		spalten: [
			{ key: 'belegdatum', label: 'Belegdatum', index: 4 },
			{ key: 'zahlungsdatum', label: 'Zahlungsdatum', index: 5 },
			{ key: 'bemerkung', label: 'Bemerkung', index: 6 },
			{ key: 'ust', label: 'USt', index: 7 },
			{ key: 'brutto', label: 'Brutto', index: 8 },
			{ key: 'belege', label: 'Belege (📎)', index: 9 }
		]
	},
	finanzierungen: {
		titel: 'Finanzierungen',
		spalten: [
			{ key: 'art', label: 'Art', index: 3 },
			{ key: 'beschreibung', label: 'Beschreibung', index: 4 },
			{ key: 'betrag', label: 'Betrag', index: 5 },
			{ key: 'belege', label: 'Belege (📎)', index: 6 }
		]
	},
	anlagen: {
		titel: 'Anlagen',
		spalten: [
			{ key: 'angeschafft', label: 'Angeschafft', index: 3 },
			{ key: 'methode', label: 'Abschreibung', index: 4 },
			{ key: 'ak', label: 'Anschaffungskosten', index: 5 },
			{ key: 'afa', label: 'AfA im Jahr', index: 6 },
			{ key: 'restwert', label: 'Restwert', index: 7 },
			{ key: 'belege', label: 'Belege (📎)', index: 8 }
		]
	}
} as const;

export type Tabelle = keyof typeof TABELLEN;

/** Gespeicherte Auswahl bereinigen: nur bekannte Tabellen/Spalten. */
export function ausgeblendeteSpalten(roh: unknown): Record<Tabelle, string[]> {
	const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
	return Object.fromEntries(
		(Object.keys(TABELLEN) as Tabelle[]).map((t) => {
			const erlaubt = new Set<string>(TABELLEN[t].spalten.map((s) => s.key));
			const liste = Array.isArray(r[t]) ? (r[t] as unknown[]) : [];
			return [t, liste.filter((x): x is string => typeof x === 'string' && erlaubt.has(x))];
		})
	) as Record<Tabelle, string[]>;
}

/** CSS, das die ausgeblendeten Spalten einer Tabelle (data-tabelle="…") versteckt. */
export function spaltenCss(t: Tabelle, aus: string[]) {
	return TABELLEN[t].spalten
		.filter((s) => aus.includes(s.key))
		.map((s) => `table[data-tabelle="${t}"] tr > :nth-child(${s.index}){display:none}`)
		.join('');
}
