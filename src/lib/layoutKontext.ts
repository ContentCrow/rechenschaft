import { getContext, setContext } from 'svelte';

/** Vom Layout bereitgestellt: Menü (mobil) und globale Suche öffnen – genutzt von der Kopfzeile. */
export interface LayoutKontext {
	menueOeffnen(): void;
	sucheOeffnen(): void;
	glockeOeffnen(): void;
	/** Anzahl ungelesener Benachrichtigungen (reaktiv über Getter). */
	readonly ungelesen: number;
}

const SCHLUESSEL = Symbol('layout');
export const setzeLayoutKontext = (k: LayoutKontext) => setContext(SCHLUESSEL, k);
export const layoutKontext = () => getContext<LayoutKontext | undefined>(SCHLUESSEL);
