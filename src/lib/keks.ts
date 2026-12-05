/**
 * Cookies im Browser lesen und setzen (Thema, Menübreite).
 *
 * In der Desktop-Hülle (app://) ist `document.cookie` leer: Dort verwaltet der Hauptprozess die
 * Cookies und stellt über die Brücke nur die freigegebenen bereit.
 */
import { desktop } from './desktop';

export function leseKekse(): string {
	return desktop()?.kekse() ?? document.cookie;
}

/** Setzt ein Cookie für ein Jahr, Pfad „/“. */
export function setzeKeks(name: string, wert: string) {
	const zeile = `${name}=${wert}; path=/; max-age=31536000; SameSite=Lax`;
	const b = desktop();
	if (b) b.setzeKeks(zeile);
	else document.cookie = zeile;
}
