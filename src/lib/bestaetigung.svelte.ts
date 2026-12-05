/**
 * Eigener Bestätigungsdialog statt window.confirm(). Ein Dialog im Layout zeigt die Frage;
 * `frage()` liefert true/false. Für Formulare: `use:enhance={mitBestaetigung('…')}`.
 */
import type { SubmitFunction } from '$app/forms';

interface Offen {
	text: string;
	knopf: string;
	gefahr: boolean;
	antwort: (ok: boolean) => void;
}

export const bestaetigung = $state<{ offen: Offen | null }>({ offen: null });

export function frage(
	text: string,
	opts: { knopf?: string; gefahr?: boolean } = {}
): Promise<boolean> {
	const loeschen = /lösch|entfern/i.test(text);
	return new Promise((antwort) => {
		bestaetigung.offen?.antwort(false);
		bestaetigung.offen = {
			text,
			knopf: opts.knopf ?? (loeschen ? 'Löschen' : 'Bestätigen'),
			gefahr: opts.gefahr ?? loeschen,
			antwort: (ok) => {
				bestaetigung.offen = null;
				antwort(ok);
			}
		};
	});
}

const BESTAETIGT = 'bestaetigt';

/**
 * Formular erst nach Bestätigung absenden. `text` kann vom gedrückten Knopf abhängen
 * (null = ohne Rückfrage). `weiter` ist der übliche enhance-Rückruf danach.
 */
export function mitBestaetigung(
	text: string | ((submitter: HTMLElement | null) => string | null),
	weiter?: SubmitFunction
): SubmitFunction {
	return (eingabe) => {
		const form = eingabe.formElement;
		const t = typeof text === 'function' ? text(eingabe.submitter) : text;
		if (t === null || form.dataset[BESTAETIGT] === '1') {
			delete form.dataset[BESTAETIGT];
			return weiter?.(eingabe);
		}
		eingabe.cancel();
		const knopf = eingabe.submitter as HTMLButtonElement | null;
		frage(t).then((ok) => {
			if (!ok) return;
			form.dataset[BESTAETIGT] = '1';
			form.requestSubmit(knopf && knopf.form === form ? knopf : undefined);
		});
	};
}
