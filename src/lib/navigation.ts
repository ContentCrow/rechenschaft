import { goto } from '$app/navigation';
import { page } from '$app/state';
import { mitQuery } from '#lib/domain/query.js';

/**
 * Ändert Query-Parameter der aktuellen Seite und bleibt dort (Filter, Sortierung, Schalter in
 * Komponenten, die auf mehreren Seiten stehen). Ersetzt den Verlaufseintrag und behält den Fokus.
 */
export function setzeQuery(aenderungen: Record<string, string | null | undefined>) {
	const q = mitQuery(page.url.search, aenderungen);
	const ziel = q === '?' ? page.url.pathname : `${page.url.pathname}${q}`;
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- bleibt auf der aktuellen Seite; page.url.pathname enthält den Basispfad schon
	return goto(ziel, { replace: true, reset: false });
}
