import { page } from '$app/state';

/**
 * Formular-Aktion unter Beibehaltung der aktuellen URL-Parameter (Reiter, Filter, Jahr, Sortierung).
 * SvelteKit 3 navigiert nach einer Aktion auf die Aktions-Adresse ohne die Aktion selbst –
 * mit `action="?/name"` gingen dabei alle Parameter verloren.
 */
export function aktion(name: string): string {
	const p = new URLSearchParams(page.url.search);
	for (const k of [...p.keys()]) if (k.startsWith('/')) p.delete(k);
	const q = p.toString();
	return `?${q ? `${q}&` : ''}/${name}`;
}
