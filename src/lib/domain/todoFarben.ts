/**
 * Dezente Kartenfarben für To-dos. Klassen stehen ausgeschrieben im Quelltext, damit Tailwind
 * sie findet. Aus Vereinbarungen erzeugte To-dos sind ohne eigene Wahl violett.
 */
export const TODO_FARBEN = {
	rot: { titel: 'Rot', punkt: 'bg-rose-400', karte: 'border-l-rose-400 bg-rose-50' },
	orange: { titel: 'Orange', punkt: 'bg-amber-400', karte: 'border-l-amber-400 bg-amber-50' },
	gruen: { titel: 'Grün', punkt: 'bg-emerald-400', karte: 'border-l-emerald-400 bg-emerald-50' },
	blau: { titel: 'Blau', punkt: 'bg-sky-400', karte: 'border-l-sky-400 bg-sky-50' },
	violett: { titel: 'Violett', punkt: 'bg-violet-400', karte: 'border-l-violet-400 bg-violet-50' },
	grau: { titel: 'Grau', punkt: 'bg-stone-400', karte: 'border-l-stone-400 bg-stone-100' }
} as const;

export type TodoFarbe = keyof typeof TODO_FARBEN;

export const istTodoFarbe = (x: unknown): x is TodoFarbe =>
	typeof x === 'string' && Object.hasOwn(TODO_FARBEN, x);

/** Angezeigte Farbe: eigene Wahl, sonst Violett für Abrechnungs-To-dos aus Vereinbarungen. */
export function farbeVon(t: { farbe: string | null; vereinbarungId: number | null }) {
	if (istTodoFarbe(t.farbe)) return t.farbe;
	return t.vereinbarungId ? 'violett' : null;
}
