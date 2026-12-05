import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import {
	berichtsWaehrung,
	euerBericht,
	euerJahre,
	loescheKurs,
	schaetzungsEingaben,
	setzeBerichtsWaehrung,
	setzeKurs,
	speichereSchaetzungsEingaben
} from '#lib/server/euer.js';
import { leseEingaben, schaetzeSteuer } from '#lib/domain/steuerschaetzung.js';
import { parseKursE8 } from '#lib/domain/euer.js';
import { leseDatevEinstellungen } from '#lib/server/datevExport.js';
import { datevFehlt } from '#lib/domain/datev.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const jahre = euerJahre(db, firmaId);
	// Standard: Vorjahr (das Jahr der nächsten Steuererklärung), falls vorhanden
	const vorjahr = new Date().getFullYear() - 1;
	const jahr =
		Number(url.searchParams.get('jahr')) || (jahre.includes(vorjahr) ? vorjahr : jahre[0]);
	const bericht = euerBericht(db, firmaId, jahr);
	const eingaben = schaetzungsEingaben(db, firmaId, jahr);
	return {
		jahre,
		datevBereit: datevFehlt(leseDatevEinstellungen(db, firmaId)).length === 0,
		bericht,
		eingaben,
		schaetzung: schaetzeSteuer(jahr, bericht.ergebnis.gewinn / 100, eingaben)
	};
};

export const actions = {
	waehrung: async ({ request, locals }) => {
		try {
			setzeBerichtsWaehrung(
				db,
				locals.nutzer!.firmaId,
				String((await request.formData()).get('waehrung') ?? '')
			);
		} catch (e) {
			return fail(400, { bereich: 'waehrung', fehler: (e as Error).message });
		}
		return { bereich: 'waehrung', gespeichert: true };
	},
	kurs: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const f = await request.formData();
		const jahr = Number(f.get('jahr'));
		const waehrung = berichtsWaehrung(db, firmaId);
		if (!waehrung)
			return fail(400, { bereich: 'kurs', fehler: 'Bitte zuerst eine Währung festlegen.' });
		if (f.get('loeschen')) {
			loescheKurs(db, firmaId, waehrung, jahr);
			return { bereich: 'kurs', gespeichert: true };
		}
		try {
			const kurs = parseKursE8(String(f.get('kurs') ?? ''));
			setzeKurs(db, firmaId, waehrung, jahr, kurs, String(f.get('quelle') ?? '').trim());
		} catch (e) {
			return fail(400, { bereich: 'kurs', fehler: (e as Error).message });
		}
		return { bereich: 'kurs', gespeichert: true };
	},
	schaetzung: async ({ request, locals }) => {
		const f = Object.fromEntries((await request.formData()).entries()) as Record<string, string>;
		const jahr = Number(f.jahr);
		if (!Number.isInteger(jahr))
			return fail(400, { bereich: 'schaetzung', fehler: 'Ungültiges Jahr.' });
		const r = leseEingaben(f);
		if (!r.ok)
			return fail(400, {
				bereich: 'schaetzung',
				fehler: `Bitte prüfen: ${Object.keys(r.fehler).join(', ')}`
			});
		speichereSchaetzungsEingaben(db, locals.nutzer!.firmaId, jahr, r.werte);
		return { bereich: 'schaetzung', gespeichert: true };
	}
} satisfies Actions;
