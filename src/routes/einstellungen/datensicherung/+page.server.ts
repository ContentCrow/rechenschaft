import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import {
	einstellungen,
	entferneZiel,
	gleichesLaufwerk,
	legeZielAn,
	letzteLaeufe,
	schalteZiel,
	sichere,
	sicherungLaeuft,
	sicherungsAmpel,
	zielAmpel,
	zieleListe
} from '#lib/server/sicherung.js';
import { leseZielEingabe } from '#lib/server/sicherungsZiele.js';
import { erzeugeSshSchluessel } from '#lib/server/sshSchluessel.js';
import { resticProgramm } from '#lib/server/resticAufruf.js';
import {
	laufendeProben,
	pruefeZiel,
	wiederhergestelltHinweis
} from '#lib/server/wiederherstellung.js';
import { fehlertext, protokolliere } from '#lib/server/protokoll.js';
import { bestaetigeNotfallblatt, notfallblattAktuell } from '#lib/server/notfallblatt.js';
import type { Actions, PageServerLoad } from './$types';

/** Erzeugte SSH-Schlüssel bis zum Speichern des Ziels (nur im Speicher, nicht im Formular) */
const ausstehend = new Map<string, { privat: string; oeffentlich: string; zeit: number }>();

export const load: PageServerLoad = () => {
	const e = einstellungen(db);
	return {
		programm: resticProgramm() !== null,
		laeuft: sicherungLaeuft(),
		proben: laufendeProben(),
		ampel: sicherungsAmpel(db),
		notfallblattBestaetigt: e.notfallblattBestaetigtAm?.toISOString() ?? null,
		notfallblattAktuell: notfallblattAktuell(db),
		wiederhergestellt: wiederhergestelltHinweis(DATEN_VERZEICHNIS),
		// Ohne Geheimnisse: nur, was die Seite anzeigt
		ziele: zieleListe(db).map((z) => ({
			id: z.id,
			art: z.art,
			name: z.name,
			adresse: z.adresse,
			aktiv: z.aktiv,
			oeffentlicherSchluessel: z.zugang?.oeffentlich ?? null,
			letzteSicherungAm: z.letzteSicherungAm?.toISOString() ?? null,
			letzteProbeAm: z.letzteProbeAm?.toISOString() ?? null,
			letzterFehler: z.letzterFehler,
			probeFehler: z.probeFehler,
			ampel: zielAmpel(z),
			gleichesLaufwerk: z.art === 'ordner' && gleichesLaufwerk(DATEN_VERZEICHNIS, z.adresse)
		})),
		laeufe: letzteLaeufe(db, undefined, 15).map((l) => ({
			id: l.id,
			art: l.art,
			zielId: l.zielId,
			beginn: l.beginn.toISOString(),
			ok: l.ok,
			meldung: l.meldung
		}))
	};
};

const nutzerFirma = (locals: App.Locals) => locals.nutzer!.firmaId;

export const actions = {
	schluessel: async () => {
		for (const [k, v] of ausstehend) if (Date.now() - v.zeit > 3_600_000) ausstehend.delete(k);
		try {
			const s = erzeugeSshSchluessel();
			const token = randomUUID();
			ausstehend.set(token, { ...s, zeit: Date.now() });
			return { sshToken: token, oeffentlich: s.oeffentlich };
		} catch (e) {
			return fail(500, { fehler: (e as Error).message });
		}
	},
	anlegen: async ({ request }) => {
		const f = await request.formData();
		const token = String(f.get('sshToken') ?? '');
		const schluessel = ausstehend.get(token);
		if (f.get('art') === 'sftp' && schluessel) {
			f.set('privat', schluessel.privat);
			f.set('oeffentlich', schluessel.oeffentlich);
		}
		const { ziel, fehler } = leseZielEingabe(f);
		const werte = Object.fromEntries(
			[...f.entries()]
				.filter(([k]) => !['geheim', 'privat'].includes(k))
				.map(([k, v]) => [k, String(v)])
		);
		if (!ziel) return fail(400, { fehler, werte, sshOeffentlich: schluessel?.oeffentlich });
		try {
			await legeZielAn(db, DATEN_VERZEICHNIS, ziel);
		} catch (e) {
			return fail(400, {
				fehler: `Das Ziel ist nicht nutzbar: ${(e as Error).message}`,
				werte,
				sshOeffentlich: schluessel?.oeffentlich
			});
		}
		ausstehend.delete(token);
		return { angelegt: ziel.name };
	},
	probe: async ({ request }) => {
		const id = Number((await request.formData()).get('id'));
		const r = await pruefeZiel(db, DATEN_VERZEICHNIS, id);
		return { probe: r };
	},
	hinweisWeg: async () => {
		rmSync(join(DATEN_VERZEICHNIS, 'wiederhergestellt.json'), { force: true });
		return { hinweisWeg: true };
	},
	notfallblatt: async () => {
		bestaetigeNotfallblatt(db);
		return { notfallblatt: true };
	},
	entfernen: async ({ request }) => {
		entferneZiel(db, Number((await request.formData()).get('id')));
		return { entfernt: true };
	},
	schalten: async ({ request }) => {
		const f = await request.formData();
		schalteZiel(db, Number(f.get('id')), f.get('aktiv') === '1');
		return { geschaltet: true };
	},
	jetzt: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		// Läuft im Hintergrund weiter; die Seite fragt den Stand ab. Läuft schon eine Sicherung ohne
		// dieses Ziel, kommt es danach an die Reihe.
		sichere(db, DATEN_VERZEICHNIS, nutzerFirma(locals), id ? [id] : undefined).catch((e) =>
			protokolliere(db, {
				quelle: 'server',
				pfad: 'Datensicherung',
				status: 0,
				meldung: fehlertext(e)
			})
		);
		return { gestartet: true };
	}
} satisfies Actions;
