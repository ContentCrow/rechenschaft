import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	anzahlRechnungen,
	archiviereKunde,
	holeKunde,
	loescheKunde,
	NummerVergebenFehler,
	speichereKunde,
	zahlungsbedingungenListe
} from '#lib/server/kunden.js';
import { kundenName, validiereKunde } from '#lib/domain/kunde.js';
import { listeKunden } from '#lib/server/kunden.js';
import { nachbarnSortiert } from '#lib/server/blaettern.js';
import { KUNDE_SPALTEN } from '#lib/domain/listen.js';
import {
	erzeugeAbrechnungsTodos,
	listeTodos,
	notizenListe,
	vereinbarungenZu
} from '#lib/server/notizen.js';
import { notizAktionen } from '#lib/server/notizAktionen.js';
import { kontingentStaende, listeZeiten } from '#lib/server/zeiten.js';
import { erstelleEntwurf, listeRechnungen } from '#lib/server/rechnungen.js';
import { listeAngebote } from '#lib/server/angebote.js';
import type { Actions, PageServerLoad } from './$types';

function kundeOder404(firmaId: number, idParam: string) {
	const id = Number(idParam);
	const k = Number.isInteger(id) ? holeKunde(db, firmaId, id) : undefined;
	if (!k) error(404, 'Kunde nicht gefunden');
	return k;
}

export const load: PageServerLoad = ({ locals, params, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const kunde = kundeOder404(firmaId, params.id);
	const tab = url.searchParams.get('tab') ?? 'stammdaten';
	if (tab === 'todos') erzeugeAbrechnungsTodos(db, firmaId);
	return {
		kunde,
		tab,
		notizen: notizenListe(db, firmaId, {
			kundeId: kunde.id,
			neuesteZuerst: url.searchParams.get('reihenfolge') !== 'alt'
		}),
		vereinbarungen: vereinbarungenZu(db, firmaId, kunde.id),
		todos: listeTodos(db, firmaId, { kundeId: kunde.id, erledigteTage: null }),
		zeiten: tab === 'zeiten' ? listeZeiten(db, firmaId, { kundeId: kunde.id }) : [],
		kontingent: kontingentStaende(db, firmaId).get(kunde.id) ?? null,
		kontakte: listeKunden(db, firmaId)
			.filter((k) => k.id !== kunde.id)
			.map((k) => ({ id: k.id, name: kundenName(k), nummer: k.nummer })),
		rechnungen: anzahlRechnungen(db, kunde.id),
		angebotsliste:
			tab === 'angebote' ? listeAngebote(db, firmaId).filter((a) => a.kundeId === kunde.id) : [],
		rechnungsliste:
			tab === 'rechnungen'
				? listeRechnungen(db, firmaId).filter((r) => r.kundeId === kunde.id)
				: [],
		blaettern: nachbarnSortiert(
			listeKunden(db, firmaId, {
				suche: url.searchParams.get('q') ?? '',
				archiviert: url.searchParams.get('archiv') === '1'
			}),
			KUNDE_SPALTEN,
			kunde.id,
			(id) => `/kunden/${id}`,
			url.searchParams
		),
		zahlungsbedingungen: zahlungsbedingungenListe(db, firmaId)
	};
};

export const actions = {
	speichern: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const kunde = kundeOder404(firmaId, params.id);
		const eingabe = Object.fromEntries((await request.formData()).entries()) as Record<
			string,
			string
		>;
		const r = validiereKunde(eingabe);
		if (!r.ok)
			return fail(400, { werte: { ...r.werte, rabatt: eingabe.rabatt }, fehler: r.fehler });
		try {
			speichereKunde(db, firmaId, kunde.id, r.werte);
		} catch (e) {
			if (e instanceof NummerVergebenFehler)
				return fail(400, { werte: r.werte, fehler: { nummer: e.message } });
			throw e;
		}
		return { gespeichert: true };
	},
	archivieren: ({ locals, params }) => {
		const k = kundeOder404(locals.nutzer!.firmaId, params.id);
		archiviereKunde(db, locals.nutzer!.firmaId, k.id, k.archiviertAm === null);
	},
	loeschen: ({ locals, params }) => {
		const k = kundeOder404(locals.nutzer!.firmaId, params.id);
		try {
			loescheKunde(db, locals.nutzer!.firmaId, k.id);
		} catch (e) {
			return fail(400, { loeschFehler: (e as Error).message });
		}
		redirect(303, '/kunden');
	},
	rechnungNeu: ({ locals, params }) => {
		const k = kundeOder404(locals.nutzer!.firmaId, params.id);
		const r = erstelleEntwurf(db, locals.nutzer!.firmaId, locals.nutzer!.id, k.id);
		redirect(303, `/rechnungen/${r.id}/bearbeiten`);
	},
	...notizAktionen((e) => kundeOder404(e.locals.nutzer!.firmaId, e.params.id!).id)
} satisfies Actions;
