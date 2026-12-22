import { randomUUID } from 'node:crypto';
import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { eRechnungAusstellbar, pruefeERechnungZu } from '#lib/server/xrechnung.js';
import { schliesseRechnungAb } from '#lib/server/abschluss.js';
import {
	AktionNichtMoeglich,
	bezahltCent,
	dokumentEingabe,
	erfasseErstattung,
	erfasseZahlung,
	holeRechnung,
	kopiere,
	loescheEntwurf,
	loescheZahlung,
	nimmAbschlussZurueck,
	offeneErstattungCent,
	pruefeZuruecknehmen,
	storniere,
	stornoZu,
	ZahlungBestaetigen,
	zahlungenZu
} from '#lib/server/rechnungen.js';
import { istIsoDatum, heuteIso } from '#lib/domain/datum.js';
import { formatEuro, parseBetragCent } from '#lib/domain/geld.js';
import { ladeDokument } from '#lib/server/dokument.js';
import { aktivitaetenZu } from '#lib/server/aktivitaeten.js';
import { pruefeAbschluss } from '#lib/domain/rechnung.js';
import { holeKunde } from '#lib/server/kunden.js';
import { listeRechnungen } from '#lib/server/rechnungen.js';
import { filtereRechnungen } from '#lib/domain/rechnungFilter.js';
import { nachbarnSortiert } from '#lib/server/blaettern.js';
import { RECHNUNG_SPALTEN } from '#lib/domain/listen.js';
import { angeboteZuRechnung } from '#lib/server/angebote.js';
import type { Actions, PageServerLoad } from './$types';

function rechnungOder404(firmaId: number, id: string) {
	const r = holeRechnung(db, firmaId, Number(id));
	if (!r) error(404, 'Rechnung nicht gefunden');
	return r;
}

export const load: PageServerLoad = ({ locals, params, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const r = rechnungOder404(firmaId, params.id);
	const original = r.stornoZuId ? holeRechnung(db, firmaId, r.stornoZuId) : null;
	// Kontaktdaten: bei abgeschlossenen Rechnungen aus dem Schnappschuss, sonst aktuell
	const k =
		(r.kundeSnapshot as Record<string, string> | null) ??
		(r.kundeId ? holeKunde(db, firmaId, r.kundeId) : null);
	const kunde = k
		? {
				id: r.kundeId,
				name:
					k.typ === 'firma'
						? k.firmenname
						: [k.titel, k.vorname, k.nachname].filter(Boolean).join(' '),
				zusatz: k.typ === 'firma' ? k.namenszusatz : '',
				email: k.email ?? '',
				telefon: k.telefon || k.mobil || ''
			}
		: null;
	const liste = filtereRechnungen(
		listeRechnungen(db, firmaId),
		url.searchParams.get('status') ?? 'alle',
		url.searchParams.get('q') ?? ''
	);
	return {
		rechnung: r,
		/** Angebote, aus denen diese Rechnung entstanden bzw. mit denen sie verknüpft ist. */
		angebote: angeboteZuRechnung(db, firmaId, r.id),
		kunde,
		blaettern: nachbarnSortiert(
			liste,
			RECHNUNG_SPALTEN,
			r.id,
			(id) => `/rechnungen/${id}`,
			url.searchParams
		),
		dok: r.quelle === 'import' ? null : ladeDokument(db, r),
		pruefung:
			r.status === 'entwurf'
				? (() => {
						const p = pruefeAbschluss(dokumentEingabe(db, r));
						const e = pruefeERechnungZu(db, r);
						const fehler = [...p.fehler, ...e.fehler];
						return { fehler, warnungen: [...p.warnungen, ...e.warnungen], ok: fehler.length === 0 };
					})()
				: null,
		eRechnung: {
			gewaehlt: r.eRechnung,
			ausstellbar: eRechnungAusstellbar(db, firmaId),
			xml: Boolean(r.xmlDateiId)
		},
		originalPdf: Boolean(r.originalPdfDateiId),
		bezahltCent: bezahltCent(db, r.id),
		aktivitaeten: aktivitaetenZu(db, firmaId, 'rechnung', r.id),
		stornoZu: original ? { id: original.id, nummer: original.nummer } : null,
		storno: (() => {
			const x = stornoZu(db, firmaId, r.id);
			return x ? { id: x.id, nummer: x.nummer } : null;
		})(),
		zahlungen: zahlungenZu(db, r.id),
		/** Nach dem Storno noch nicht erfasste Erstattung (an der Rechnung und an der Stornorechnung) */
		erstattungOffenCent: offeneErstattungCent(db, firmaId, original ?? r),
		zuruecknehmenGrund: r.status === 'entwurf' ? 'Entwurf' : pruefeZuruecknehmen(db, firmaId, r),
		/** Kennung für den Abschluss: ein doppelt gesendetes Formular schließt nur einmal ab. */
		vorgang: r.status === 'entwurf' ? randomUUID() : null,
		/** Kennung für die nächste Zahlung: ein doppelt gesendetes Formular bucht nur einmal. */
		zahlungVorgang: randomUUID(),
		heute: heuteIso()
	};
};

export const actions = {
	abschliessen: async ({ request, locals, params }) => {
		const r = rechnungOder404(locals.nutzer!.firmaId, params.id);
		const vorgang = String((await request.formData()).get('vorgang') ?? '') || undefined;
		try {
			// Nummer, eingefrorene Daten und E-Rechnung in einem Vorgang (siehe abschluss.ts)
			const e = schliesseRechnungAb(
				db,
				DATEN_VERZEICHNIS,
				locals.nutzer!.firmaId,
				r.id,
				locals.nutzer!.id,
				vorgang
			);
			if (!e.ok) return fail(400, { abschlussFehler: e.fehler });
			return { abgeschlossen: e.nummer };
		} catch (err) {
			return fail(400, { abschlussFehler: [(err as Error).message] });
		}
	},
	zahlung: async ({ request, locals, params }) => {
		const r = rechnungOder404(locals.nutzer!.firmaId, params.id);
		const f = await request.formData();
		const datum = String(f.get('datum') ?? '');
		if (!istIsoDatum(datum))
			return fail(400, { bereich: 'zahlung', fehler: 'Bitte ein gültiges Datum angeben.' });
		let betragCent: number;
		try {
			betragCent = parseBetragCent(String(f.get('betrag') ?? ''));
		} catch {
			return fail(400, { bereich: 'zahlung', fehler: 'Betrag ist keine gültige Zahl.' });
		}
		try {
			const e = erfasseZahlung(
				db,
				locals.nutzer!.firmaId,
				r.id,
				{ datum, betragCent, notiz: String(f.get('notiz') ?? '').trim() },
				locals.nutzer!.id,
				{
					vorgang: String(f.get('vorgang') ?? '') || undefined,
					bestaetigt: f.get('bestaetigt') === 'on'
				}
			);
			const rest = (r.summeBruttoCent - e.bezahltCent) * (r.summeBruttoCent < 0 ? -1 : 1);
			return {
				bereich: 'zahlung',
				zahlungErfasst:
					`Zahlung über ${formatEuro(betragCent)} erfasst. ` +
					(rest > 0
						? `Noch offen sind ${formatEuro(rest)}.`
						: rest < 0
							? `Die Rechnung ist bezahlt, ${formatEuro(-rest)} sind zu viel eingegangen.`
							: 'Die Rechnung ist vollständig bezahlt.')
			};
		} catch (e) {
			if (!(e instanceof AktionNichtMoeglich)) throw e;
			return fail(400, {
				bereich: 'zahlung',
				fehler: e.message,
				bestaetigen: e instanceof ZahlungBestaetigen
			});
		}
	},
	erstattung: async ({ request, locals, params }) => {
		const r = rechnungOder404(locals.nutzer!.firmaId, params.id);
		const f = await request.formData();
		const datum = String(f.get('datum') ?? '');
		if (!istIsoDatum(datum))
			return fail(400, { bereich: 'erstattung', fehler: 'Bitte ein gültiges Datum angeben.' });
		let betragCent: number;
		try {
			betragCent = parseBetragCent(String(f.get('betrag') ?? ''));
		} catch {
			return fail(400, { bereich: 'erstattung', fehler: 'Betrag ist keine gültige Zahl.' });
		}
		try {
			erfasseErstattung(
				db,
				locals.nutzer!.firmaId,
				r.id,
				{ datum, betragCent, notiz: String(f.get('notiz') ?? '').trim() },
				locals.nutzer!.id,
				String(f.get('vorgang') ?? '') || null
			);
			return {
				bereich: 'erstattung',
				zahlungErfasst: `Erstattung über ${formatEuro(betragCent)} erfasst.`
			};
		} catch (e) {
			if (!(e instanceof AktionNichtMoeglich)) throw e;
			return fail(400, { bereich: 'erstattung', fehler: e.message });
		}
	},
	zahlungLoeschen: async ({ request, locals, params }) => {
		const r = rechnungOder404(locals.nutzer!.firmaId, params.id);
		try {
			loescheZahlung(
				db,
				locals.nutzer!.firmaId,
				r.id,
				Number((await request.formData()).get('zahlungId')),
				locals.nutzer!.id
			);
		} catch (e) {
			if (!(e instanceof AktionNichtMoeglich)) throw e;
			return fail(400, { bereich: 'zahlungLoeschen', fehler: e.message });
		}
	},
	stornieren: async ({ request, locals, params }) => {
		const firmaId = locals.nutzer!.firmaId;
		const r = rechnungOder404(firmaId, params.id);
		const f = await request.formData();
		let s;
		try {
			s = storniere(db, firmaId, r.id, String(f.get('grund') ?? ''), locals.nutzer!.id);
		} catch (e) {
			if (e instanceof AktionNichtMoeglich)
				return fail(400, { bereich: 'storno', fehler: e.message });
			throw e;
		}
		if (f.get('korrektur') === 'on') {
			const k = kopiere(db, firmaId, r.id, locals.nutzer!.id);
			redirect(303, `/rechnungen/${k.id}/bearbeiten`);
		}
		redirect(303, `/rechnungen/${s.id}`);
	},
	kopieren: ({ locals, params }) => {
		const r = rechnungOder404(locals.nutzer!.firmaId, params.id);
		const k = kopiere(db, locals.nutzer!.firmaId, r.id, locals.nutzer!.id);
		redirect(303, `/rechnungen/${k.id}/bearbeiten`);
	},
	zuruecknehmen: ({ locals, params }) => {
		const r = rechnungOder404(locals.nutzer!.firmaId, params.id);
		try {
			nimmAbschlussZurueck(db, locals.nutzer!.firmaId, r.id, locals.nutzer!.id);
		} catch (e) {
			if (e instanceof AktionNichtMoeglich)
				return fail(400, { bereich: 'zuruecknehmen', fehler: e.message });
			throw e;
		}
		redirect(303, `/rechnungen/${r.id}/bearbeiten`);
	},
	loeschen: ({ locals, params }) => {
		const r = rechnungOder404(locals.nutzer!.firmaId, params.id);
		try {
			loescheEntwurf(db, locals.nutzer!.firmaId, r.id);
		} catch (err) {
			return fail(400, { loeschFehler: (err as Error).message });
		}
		redirect(303, '/rechnungen');
	}
} satisfies Actions;
