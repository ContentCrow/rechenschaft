import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { leseDatevEinstellungen, speichereDatevEinstellungen } from '#lib/server/datevExport.js';
import { AUSGABEN_KATEGORIEN, datevFehlt, KONTEN, type Skr } from '#lib/domain/datev.js';
import { euerJahre } from '#lib/server/euer.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const firmaId = locals.nutzer!.firmaId;
	const e = leseDatevEinstellungen(db, firmaId);
	return { einstellungen: e, fehlt: datevFehlt(e), jahre: euerJahre(db, firmaId) };
};

export const actions = {
	speichern: async ({ request, locals }) => {
		const f = await request.formData();
		const t = (k: string) => String(f.get(k) ?? '').trim();
		const skr: Skr = t('skr') === '04' ? '04' : '03';
		const konten: Record<string, string> = {};
		const fehler: string[] = [];
		for (const k of [...Object.keys(KONTEN), ...Object.keys(AUSGABEN_KATEGORIEN)]) {
			const wert = t(`konto_${k}`);
			if (!wert) continue;
			if (!/^\d{1,9}$/.test(wert)) fehler.push(`Konto „${wert}“ ist keine Kontonummer.`);
			else konten[k] = wert;
		}
		const e = { berater: t('berater'), mandant: t('mandant'), skr, konten };
		if (e.berater && !/^\d{4,7}$/.test(e.berater)) fehler.push('Beraternummer: 4 bis 7 Ziffern.');
		if (e.mandant && !/^\d{1,5}$/.test(e.mandant)) fehler.push('Mandantennummer: 1 bis 5 Ziffern.');
		if (fehler.length) return fail(400, { fehler });
		speichereDatevEinstellungen(db, locals.nutzer!.firmaId, e);
		return { gespeichert: true };
	}
} satisfies Actions;
