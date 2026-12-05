import { leseKekse, setzeKeks } from './keks';

/** Darstellung je Gerät: Cookie „thema“, ausgewertet in app.html vor dem ersten Zeichnen. */
export type Thema = 'system' | 'hell' | 'dunkel';

export const THEMA_TEXT: Record<Thema, string> = {
	system: 'Automatisch',
	hell: 'Hell',
	dunkel: 'Dunkel'
};
export const THEMA_ICON: Record<Thema, string> = {
	system: 'auto',
	hell: 'sonne',
	dunkel: 'mond'
};
const REIHENFOLGE: Thema[] = ['system', 'hell', 'dunkel'];

const systemDunkel = () => matchMedia('(prefers-color-scheme: dark)').matches;

export function leseThema(): Thema {
	const m = /(?:^|; )thema=(hell|dunkel|system)/.exec(leseKekse());
	return (m?.[1] as Thema) ?? 'system';
}

/** Setzt data-theme auf <html> passend zur Wahl. */
export function wendeThemaAn(t: Thema = leseThema()) {
	const dunkel = t === 'dunkel' || (t === 'system' && systemDunkel());
	document.documentElement.dataset.theme = dunkel ? 'dark' : 'light';
}

export function setzeThema(t: Thema) {
	setzeKeks('thema', t);
	wendeThemaAn(t);
}

export const naechstesThema = (t: Thema): Thema =>
	REIHENFOLGE[(REIHENFOLGE.indexOf(t) + 1) % REIHENFOLGE.length];

/** Folgt Systemwechseln (z. B. abends automatisch dunkel), solange „Automatisch“ gewählt ist. */
export function beobachteSystem(): () => void {
	const mq = matchMedia('(prefers-color-scheme: dark)');
	const f = () => leseThema() === 'system' && wendeThemaAn('system');
	mq.addEventListener('change', f);
	return () => mq.removeEventListener('change', f);
}
