/**
 * Systembenachrichtigungen der Desktop-App. Die Hülle (desktop/main.mjs) hinterlegt vor dem Start
 * eine Funktion, die eine Meldung über das Betriebssystem anzeigt. Im Serverbetrieb fehlt sie –
 * dort bleibt es bei Web-Push.
 */
export interface SystemMeldung {
	titel: string;
	text: string;
	/** Pfad innerhalb der App, der beim Klick geöffnet wird */
	url: string;
}

type Melder = (m: SystemMeldung) => boolean;

export function systemMelder(): Melder | null {
	return (globalThis as { __rechenschaftMelde?: Melder }).__rechenschaftMelde ?? null;
}

/** Läuft die App als Desktop-Programm mit Systembenachrichtigungen? */
export const systemMeldungenVerfuegbar = () => systemMelder() !== null;
