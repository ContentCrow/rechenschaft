import { randomUUID } from 'node:crypto';
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { resticProgramm, type ResticZiel } from '#lib/server/resticAufruf.js';
import { leseZielEingabe } from '#lib/server/sicherungsZiele.js';
import { erzeugeSshSchluessel } from '#lib/server/sshSchluessel.js';
import {
	bereiteWiederherstellungVor,
	leseSchluessel,
	listeGenerationen,
	verwerfeWiederherstellung
} from '#lib/server/wiederherstellung.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * Wiederherstellung auf einem frischen Rechner (nur vor der Einrichtung, siehe hooks.server.ts).
 * Zugangsdaten, Passwort und Schlüssel bleiben zwischen den Schritten nur im Speicher.
 */
type Sitzung = { ziel: ResticZiel; passwort: string; schluessel: string; zeit: number };
const sitzungen = new Map<string, Sitzung>();
const sshSchluessel = new Map<string, { privat: string; oeffentlich: string }>();

const raeumeAuf = () => {
	for (const [k, v] of sitzungen) if (Date.now() - v.zeit > 3_600_000) sitzungen.delete(k);
};

/** Anschluss der Desktop-Hülle (desktop/main.mjs) */
type Wiederherstellen = {
	hindernis: () => string | null;
	uebernimm: (
		hex: string,
		info: {
			schluesselPruefwert: string | null;
			generation: string;
			erstelltAm: string;
			dateien: number;
		}
	) => { ok: boolean; fehler?: string };
};
const huelle = () =>
	(globalThis as { __rechenschaftWiederherstellen?: Wiederherstellen })
		.__rechenschaftWiederherstellen;

export const load: PageServerLoad = () => ({
	moeglich: resticProgramm() !== null && huelle() !== undefined,
	hindernis: huelle()?.hindernis() ?? null
});

export const actions = {
	schluessel: async () => {
		try {
			const s = erzeugeSshSchluessel();
			const token = randomUUID();
			sshSchluessel.set(token, s);
			return { sshToken: token, oeffentlich: s.oeffentlich };
		} catch (e) {
			return fail(500, { fehler: (e as Error).message });
		}
	},
	suchen: async ({ request }) => {
		raeumeAuf();
		const f = await request.formData();
		const ssh = sshSchluessel.get(String(f.get('sshToken') ?? ''));
		if (f.get('art') === 'sftp' && ssh) {
			f.set('privat', ssh.privat);
			f.set('oeffentlich', ssh.oeffentlich);
		}
		const werte = Object.fromEntries(
			[...f.entries()]
				.filter(([k]) => !['geheim', 'privat', 'passwort', 'schluessel'].includes(k))
				.map(([k, v]) => [k, String(v)])
		);
		const { ziel, fehler } = leseZielEingabe(f);
		if (!ziel) return fail(400, { fehler, werte, sshOeffentlich: ssh?.oeffentlich });
		const passwort = String(f.get('passwort') ?? '')
			.trim()
			.toUpperCase();
		const schluessel = leseSchluessel(String(f.get('schluessel') ?? ''));
		if (!passwort)
			return fail(400, {
				fehler: 'Bitte das Sicherungspasswort vom Notfallblatt eintippen.',
				werte
			});
		if (!schluessel)
			return fail(400, {
				fehler:
					'Der Wiederherstellungsschlüssel hat 64 Zeichen (0–9, A–F) – bitte vom Notfallblatt abtippen.',
				werte
			});
		const rz: ResticZiel = { art: ziel.art, adresse: ziel.adresse, zugang: ziel.zugang };
		try {
			const generationen = await listeGenerationen(DATEN_VERZEICHNIS, rz, passwort);
			if (!generationen.length)
				return fail(400, { fehler: 'In diesem Ziel liegt keine Sicherung.', werte });
			const token = randomUUID();
			sitzungen.set(token, { ziel: rz, passwort, schluessel, zeit: Date.now() });
			return { token, generationen: generationen.slice(0, 30), werte };
		} catch (e) {
			return fail(400, { fehler: (e as Error).message, werte, sshOeffentlich: ssh?.oeffentlich });
		}
	},
	wiederherstellen: async ({ request }) => {
		const f = await request.formData();
		const token = String(f.get('token') ?? '');
		const s = sitzungen.get(token);
		if (!s) return fail(400, { fehler: 'Die Sitzung ist abgelaufen – bitte erneut suchen.' });
		const h = huelle();
		if (!h) return fail(400, { fehler: 'Die Wiederherstellung gibt es nur in der Desktop-App.' });
		// Vor dem Auspacken prüfen: Ohne Schlüsselbund wäre die ganze Arbeit umsonst
		const hindernis = h.hindernis();
		if (hindernis) return fail(400, { fehler: hindernis, token });
		try {
			const p = await bereiteWiederherstellungVor(
				db,
				DATEN_VERZEICHNIS,
				s.ziel,
				s.passwort,
				s.schluessel,
				String(f.get('schnappschuss') ?? 'latest')
			);
			const r = h.uebernimm(s.schluessel, {
				schluesselPruefwert: p.manifest.schluesselPruefwert,
				generation: p.manifest.generation,
				erstelltAm: p.manifest.erstelltAm,
				dateien: p.dateien
			});
			if (!r.ok) {
				verwerfeWiederherstellung(DATEN_VERZEICHNIS);
				return fail(400, { fehler: r.fehler ?? 'Der Schlüssel ließ sich nicht ablegen.', token });
			}
			sitzungen.delete(token);
			return { neustart: true, dateien: p.dateien, erstelltAm: p.manifest.erstelltAm };
		} catch (e) {
			return fail(400, { fehler: (e as Error).message, token });
		}
	}
} satisfies Actions;
