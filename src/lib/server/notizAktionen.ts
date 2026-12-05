/**
 * Gemeinsame Formularaktionen für Notizen, Vereinbarungen und To-dos – genutzt von der
 * Kundenansicht (Kunde fest) sowie den Seiten „Notizen & Vereinbarungen“ und „To-dos“
 * (Kunde aus dem Formularfeld `kundeId`).
 */
import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { db } from './db/index';
import { holeKunde } from './kunden';
import {
	leseNotizTodos,
	loescheNotiz,
	loescheTodo,
	loescheVereinbarung,
	rechnungAusTodo,
	speichereNotizMitTodos,
	speichereTodo,
	speichereVereinbarung,
	validiereNotiz,
	validiereTodo,
	verschiebeTodo,
	type TodoStatus
} from './notizen';
import { validiereVereinbarung } from '#lib/domain/vereinbarung.js';
import { loescheZeit, speichereZeit, validiereZeit } from './zeiten';

const STATUS: TodoStatus[] = ['offen', 'in_arbeit', 'erledigt'];

type Ereignis = RequestEvent & { locals: App.Locals };
/** Liefert den festen Kunden der Seite (Kundenansicht) oder null (Kunde kommt aus dem Formular). */
type FesterKunde = (e: Ereignis) => number | null;

const ganzzahl = (v: FormDataEntryValue | null) => {
	const n = Number(v);
	return Number.isInteger(n) && n > 0 ? n : null;
};

export function notizAktionen(festerKunde: FesterKunde = () => null) {
	/** Kunde bestimmen und prüfen, dass er zur Firma gehört. */
	const kundeAus = (e: Ereignis, f: FormData) => {
		const id = festerKunde(e) ?? ganzzahl(f.get('kundeId'));
		if (id === null) return null;
		return holeKunde(db, e.locals.nutzer!.firmaId, id) ? id : null;
	};

	return {
		notizSpeichern: async (e: Ereignis) => {
			const firmaId = e.locals.nutzer!.firmaId;
			const f = await e.request.formData();
			const roh = Object.fromEntries(
				[...f.entries()].filter(([, v]) => typeof v === 'string')
			) as Record<string, string>;
			const notizId = ganzzahl(f.get('id'));
			const kundeId = kundeAus(e, f);
			const r = validiereNotiz(roh);
			const neu = leseNotizTodos(f);
			const fehler = { ...r.fehler } as Record<string, string>;
			if (kundeId === null) fehler.kunde = 'Bitte einen Kunden wählen.';
			if (neu.fehler) fehler.todos = neu.fehler;
			if (Object.keys(fehler).length)
				return fail(400, {
					bereich: 'notiz',
					notizId: notizId ?? 0,
					fehler: Object.values(fehler).join(' ')
				});
			const verknuepft = f.has('verknuepfungGesendet')
				? f
						.getAll('verknuepft')
						.map(ganzzahl)
						.filter((x): x is number => x !== null)
				: undefined;
			try {
				speichereNotizMitTodos(
					db,
					firmaId,
					notizId,
					{ kundeId: kundeId!, ...r.werte },
					neu.todos,
					verknuepft
				);
			} catch {
				return fail(404, {
					bereich: 'notiz',
					notizId: notizId ?? 0,
					fehler: 'Notiz nicht gefunden.'
				});
			}
			return { bereich: 'notiz', gespeichert: true, neueTodos: neu.todos.length };
		},
		notizLoeschen: async (e: Ereignis) => {
			const id = ganzzahl((await e.request.formData()).get('id'));
			if (id) loescheNotiz(db, e.locals.nutzer!.firmaId, id);
			return { bereich: 'notiz', geloescht: true };
		},
		vereinbarungSpeichern: async (e: Ereignis) => {
			const firmaId = e.locals.nutzer!.firmaId;
			const f = await e.request.formData();
			const roh = Object.fromEntries(f.entries()) as Record<string, string>;
			const kundeId = kundeAus(e, f);
			if (kundeId === null)
				return fail(400, {
					bereich: 'vereinbarung',
					vereinbarungId: roh.id ?? '',
					werte: roh,
					fehler: { kunde: 'Bitte einen Kunden wählen.' }
				});
			const r = validiereVereinbarung(roh);
			if (!r.ok)
				return fail(400, {
					bereich: 'vereinbarung',
					vereinbarungId: roh.id ?? '',
					werte: roh,
					fehler: r.fehler
				});
			speichereVereinbarung(db, firmaId, kundeId, ganzzahl(f.get('id')), r.werte);
			return { bereich: 'vereinbarung', gespeichert: true };
		},
		vereinbarungLoeschen: async (e: Ereignis) => {
			const id = ganzzahl((await e.request.formData()).get('id'));
			if (id) loescheVereinbarung(db, e.locals.nutzer!.firmaId, id);
			return { bereich: 'vereinbarung', geloescht: true };
		},
		todoSpeichern: async (e: Ereignis) => {
			const f = await e.request.formData();
			const roh = Object.fromEntries(f.entries()) as Record<string, string>;
			const fest = festerKunde(e);
			const kundeId = kundeAus(e, f);
			const r = validiereTodo({ ...roh, kundeId: kundeId ? String(kundeId) : '' });
			if (!r.ok) return fail(400, { bereich: 'todo', fehler: Object.values(r.fehler).join(' ') });
			// Ohne festen Kunden darf „ohne Kunde“ gewählt werden; mit festem Kunden immer dieser
			const werte = { ...r.werte, kundeId: fest ?? r.werte.kundeId };
			speichereTodo(db, e.locals.nutzer!.firmaId, ganzzahl(f.get('id')), werte);
			return { bereich: 'todo', gespeichert: true };
		},
		/** Status ändern und optional an Position `index` der Zielspalte einsortieren. */
		todoVerschieben: async (e: Ereignis) => {
			const f = await e.request.formData();
			const id = ganzzahl(f.get('id'));
			const status = String(f.get('status')) as TodoStatus;
			if (id === null || !STATUS.includes(status))
				return fail(400, { bereich: 'todo', fehler: 'Ungültige Angaben zum Verschieben.' });
			const roh = f.get('index');
			const index = roh === null || roh === '' ? undefined : Number(roh);
			try {
				verschiebeTodo(
					db,
					e.locals.nutzer!.firmaId,
					id,
					status,
					Number.isInteger(index) ? index : undefined
				);
			} catch {
				return fail(404, { bereich: 'todo', fehler: 'To-do nicht gefunden – bitte neu laden.' });
			}
			return { bereich: 'todo' };
		},
		todoLoeschen: async (e: Ereignis) => {
			const id = ganzzahl((await e.request.formData()).get('id'));
			if (id) loescheTodo(db, e.locals.nutzer!.firmaId, id);
			return { bereich: 'todo' };
		},
		rechnungAusTodo: async (e: Ereignis) => {
			const id = ganzzahl((await e.request.formData()).get('id'));
			if (id === null) return fail(400, { bereich: 'todo', fehler: 'To-do fehlt.' });
			let rechnung: number;
			try {
				rechnung = rechnungAusTodo(db, e.locals.nutzer!.firmaId, e.locals.nutzer!.id, id);
			} catch (x) {
				return fail(400, { bereich: 'todo', fehler: (x as Error).message });
			}
			redirect(303, `/rechnungen/${rechnung}/bearbeiten`);
		},
		zeitSpeichern: async (e: Ereignis) => {
			const f = await e.request.formData();
			const roh = Object.fromEntries(f.entries()) as Record<string, string>;
			const fest = festerKunde(e);
			const r = validiereZeit({ ...roh, kundeId: fest ? String(fest) : roh.kundeId });
			const id = ganzzahl(f.get('id'));
			if (!r.ok)
				return fail(400, {
					bereich: 'zeit',
					zeitId: id ?? 0,
					fehler: Object.values(r.fehler).join(' ')
				});
			speichereZeit(db, e.locals.nutzer!.firmaId, id, r.werte);
			return { bereich: 'zeit', gespeichert: true };
		},
		zeitLoeschen: async (e: Ereignis) => {
			const id = ganzzahl((await e.request.formData()).get('id'));
			if (id) loescheZeit(db, e.locals.nutzer!.firmaId, id);
			return { bereich: 'zeit', geloescht: true };
		}
	};
}
