import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { holeFirma, steuerstatusListe } from '#lib/server/firma.js';
import {
	aktuelleVorlagenKonfiguration,
	neueVorlagenVersion,
	speichereFirma,
	validiereFirma
} from '#lib/server/einstellungen.js';
import { alsDataUrl, leseDatei, speichereDatei } from '#lib/server/dateien.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import type { Actions, PageServerLoad } from './$types';

const LOGO_TYPEN: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/svg+xml': 'svg',
	'image/webp': 'webp'
};

export const load: PageServerLoad = ({ locals }) => {
	const firmaId = locals.nutzer!.firmaId;
	const k = aktuelleVorlagenKonfiguration(db, firmaId);
	const bild = (id: number | null | undefined) => {
		if (!id) return null;
		try {
			const { datei, inhalt } = leseDatei(db, DATEN_VERZEICHNIS, id);
			return alsDataUrl(datei.mime, inhalt);
		} catch {
			return null;
		}
	};
	return {
		firma: holeFirma(db, firmaId),
		steuerstatus: steuerstatusListe(db, firmaId),
		logoUrl: bild(k?.kopf.logoDateiId),
		unterschriftUrl: bild(k?.unterschriftDateiId)
	};
};

export const actions = {
	firma: async ({ request, locals }) => {
		const e = Object.fromEntries((await request.formData()).entries()) as Record<string, string>;
		const r = validiereFirma(e);
		if (!r.ok) return fail(400, { bereich: 'firma', werte: r.werte, fehler: r.fehler });
		speichereFirma(db, locals.nutzer!.firmaId, r.werte);
		return { bereich: 'firma', gespeichert: true };
	},
	logo: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const datei = (await request.formData()).get('logo');
		if (!(datei instanceof File) || datei.size === 0)
			return fail(400, { bereich: 'logo', logoFehler: 'Bitte eine Bilddatei auswählen.' });
		if (!LOGO_TYPEN[datei.type])
			return fail(400, { bereich: 'logo', logoFehler: 'Erlaubt sind PNG, JPG, SVG oder WebP.' });
		if (datei.size > 1024 * 1024)
			return fail(400, { bereich: 'logo', logoFehler: 'Das Logo darf höchstens 1 MB groß sein.' });
		const inhalt = Buffer.from(await datei.arrayBuffer());
		db.transaction((tx) => {
			const d = speichereDatei(tx, DATEN_VERZEICHNIS, {
				firmaId,
				besitzerTyp: 'firma',
				besitzerId: firmaId,
				art: 'logo',
				inhalt,
				name: datei.name,
				mime: datei.type
			});
			neueVorlagenVersion(db, firmaId, (k) => ({
				...k,
				kopf: { ...(k.kopf as object), logoDateiId: d.id }
			}));
		});
		return { bereich: 'logo', gespeichert: true };
	},
	unterschrift: async ({ request, locals }) => {
		const firmaId = locals.nutzer!.firmaId;
		const datei = (await request.formData()).get('unterschrift');
		const f = (t: string) => fail(400, { bereich: 'unterschrift', unterschriftFehler: t });
		if (!(datei instanceof File) || datei.size === 0) return f('Bitte eine Bilddatei auswählen.');
		if (!LOGO_TYPEN[datei.type]) return f('Erlaubt sind PNG, JPG, SVG oder WebP.');
		if (datei.size > 1024 * 1024) return f('Das Bild darf höchstens 1 MB groß sein.');
		const inhalt = Buffer.from(await datei.arrayBuffer());
		db.transaction((tx) => {
			const d = speichereDatei(tx, DATEN_VERZEICHNIS, {
				firmaId,
				besitzerTyp: 'firma',
				besitzerId: firmaId,
				art: 'unterschrift',
				inhalt,
				name: datei.name,
				mime: datei.type
			});
			neueVorlagenVersion(db, firmaId, (k) => ({ ...k, unterschriftDateiId: d.id }));
		});
		return { bereich: 'unterschrift', gespeichert: true };
	},
	unterschriftEntfernen: ({ locals }) => {
		neueVorlagenVersion(db, locals.nutzer!.firmaId, (k) => ({ ...k, unterschriftDateiId: null }));
		return { bereich: 'unterschrift', gespeichert: true };
	},
	logoEntfernen: ({ locals }) => {
		neueVorlagenVersion(db, locals.nutzer!.firmaId, (k) => ({
			...k,
			kopf: { ...(k.kopf as object), logoDateiId: null }
		}));
		return { bereich: 'logo', gespeichert: true };
	}
} satisfies Actions;
