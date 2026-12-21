/**
 * Brücke zur Desktop-Hülle (desktop/preload.cjs). Im Browser- und Server-Betrieb gibt es sie nicht,
 * `desktop()` liefert dann `undefined`.
 */
export type PasswortStatus = { gesetzt: boolean; pflicht: boolean };
export type PasswortErgebnis = { ok: boolean; fehler?: string; wiederherstellungscode?: string };

export type AktualisierungsStatus = {
	aktiv: boolean;
	version: string;
	/** „macos12“ im Paket für macOS 12 (ADR 0013), sonst leer */
	paket: string;
	kanal: 'stabil' | 'beta';
	/** Sucht von selbst nach Updates; null = noch nicht entschieden, dann nur über „Jetzt suchen“ */
	automatisch: boolean | null;
	zustand: {
		art:
			| 'aus'
			| 'bereit'
			| 'sucht'
			| 'aktuell'
			/** Im stabilen Kanal gibt es bisher nur Vorabversionen */
			| 'keine-stabile'
			| 'verfuegbar'
			/** Neue Version, aber ohne Paket für macOS 12 */
			| 'ohne-paket'
			| 'laedt'
			| 'heruntergeladen'
			| 'fehler';
		version?: string;
		/** Download-Seite (nur „verfuegbar“) */
		url?: string;
		fortschritt?: number;
		fehler?: string;
		geprueftAm?: string;
	};
};

export interface DesktopBruecke {
	kekse(): string;
	setzeKeks(zeile: string): void;
	passwort: {
		status(): Promise<PasswortStatus | null>;
		/** Festlegen (alt leer) oder ändern */
		setzen(alt: string, neu: string): Promise<PasswortErgebnis>;
		entfernen(alt: string): Promise<PasswortErgebnis>;
	};
	/** Updates über GitHub-Releases (nur im installierten Programm aktiv) */
	aktualisierung?: {
		status(): Promise<AktualisierungsStatus | null>;
		setzeKanal(kanal: 'stabil' | 'beta'): Promise<boolean>;
		/** Automatische Suche ein- oder ausschalten (fragt bei GitHub an) */
		setzeAutomatisch(an: boolean): Promise<boolean>;
		suchen(): Promise<void>;
		neustart(): Promise<void>;
	};
	/** Ordner über den Systemdialog wählen; null bei Abbruch */
	waehleOrdner?(titel: string): Promise<string | null>;
	/** Oberflächensperre nach Leerlauf (nur mit Anwendungspasswort) */
	appSperre?: {
		lesen(): Promise<{ minuten: number; auswahl: number[] } | null>;
		setzen(minuten: number): Promise<{ ok: boolean; fehler?: string }>;
		/** Sofort sperren; false ohne Anwendungspasswort */
		jetzt(): Promise<boolean>;
	};
}

export const desktop = () =>
	typeof window === 'undefined'
		? undefined
		: (window as { rechenschaftDesktop?: DesktopBruecke }).rechenschaftDesktop;

/** Mindestlänge wie in desktop/schluessel.mjs */
export const PASSWORT_MINDESTLAENGE = 10;
