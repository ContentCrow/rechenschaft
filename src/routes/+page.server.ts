import { db } from '#lib/server/db/index.js';
import { erzeugeAbrechnungsTodos, listeTodos, notizenListe } from '#lib/server/notizen.js';
import { notizAktionen } from '#lib/server/notizAktionen.js';
import { kontingentStaende, listeZeiten } from '#lib/server/zeiten.js';
import { listeKunden } from '#lib/server/kunden.js';
import { istKleinunternehmerAm, listeRechnungen } from '#lib/server/rechnungen.js';
import { euerBericht, euerMonatsWerte } from '#lib/server/euer.js';
import { zuletztBearbeitet } from '#lib/server/uebersicht.js';
import {
	leseZeitraum,
	monateVon,
	summiere,
	vergleichsZeitraum,
	verschiebe,
	zeitraumTitel,
	zeitraumWert,
	type Vergleich,
	type Zeitraum
} from '#lib/domain/dashboard.js';
import { sicherungsAmpel, zieleListe } from '#lib/server/sicherung.js';
import { resticProgramm } from '#lib/server/resticAufruf.js';
import { listeAngebote } from '#lib/server/angebote.js';
import { kundenName } from '#lib/domain/kunde.js';
import { heuteIso } from '#lib/domain/datum.js';
import { kleinunternehmerAmpel } from '#lib/domain/steuer.js';
import { zaehlendeMinuten } from '#lib/domain/zeit.js';
import type { Actions, PageServerLoad } from './$types';

const NOTIZEN_AUF_UEBERSICHT = 5;
const TODOS_AUF_UEBERSICHT = 10;

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const { module } = await parent();
	const firmaId = locals.nutzer!.firmaId;
	erzeugeAbrechnungsTodos(db, firmaId);
	const heute = heuteIso();
	const jahr = Number(heute.slice(0, 4));
	const kunden = listeKunden(db, firmaId).map((k) => ({
		id: k.id,
		name: kundenName(k),
		nummer: k.nummer
	}));

	// To-dos: offen und in Arbeit, Fällige zuerst
	const alleTodos = listeTodos(db, firmaId, { erledigteTage: 0 });
	const offen = alleTodos
		.filter((t) => t.status !== 'erledigt')
		.sort(
			(a, b) =>
				(a.faelligAm ?? '9999').localeCompare(b.faelligAm ?? '9999') ||
				(a.status === 'in_arbeit' ? -1 : 0) - (b.status === 'in_arbeit' ? -1 : 0)
		);

	// Zeitraum (Monat/Quartal/Jahr) mit Vergleich; Monatswerte aus denselben Daten wie die EÜR
	const zeitraum = leseZeitraum(
		url.searchParams.get('zeitraum'),
		url.searchParams.get('periode'),
		heute
	);
	const vergleich: Vergleich =
		url.searchParams.get('vergleich') === 'vorjahr' ? 'vorjahr' : 'vorperiode';
	const vz = vergleichsZeitraum(zeitraum, vergleich);
	const monate = euerMonatsWerte(db, firmaId, zeitraum.jahr);
	const vMonate = vz.jahr === zeitraum.jahr ? monate : euerMonatsWerte(db, firmaId, vz.jahr);
	const aktuell = leseZeitraum(zeitraum.art, null, heute);
	const index = (z: Zeitraum) => z.jahr * 12 + z.nr;
	const vor = verschiebe(zeitraum, 1);

	// Kennzahlen
	const euer = euerBericht(db, firmaId, jahr).ergebnis;
	const vorjahr = euerBericht(db, firmaId, jahr - 1).ergebnis;
	const rechnungen = listeRechnungen(db, firmaId).filter(
		(r) => r.typ === 'rechnung' && r.status === 'offen'
	);
	const monat = heute.slice(0, 7);
	const zeitenMonat = listeZeiten(db, firmaId, { von: `${monat}-01`, bis: `${monat}-31` });
	const kleinunternehmer = istKleinunternehmerAm(db, firmaId, heute);
	const angebote = listeAngebote(db, firmaId, heute);
	const angeboteOffen = angebote.filter((a) => a.anzeigeStatus === 'offen');
	const namen = new Map(kunden.map((k) => [k.id, k.name]));

	// Letzte Sicherung: das aktive Ziel, das am längsten zurückliegt, bestimmt die Aussage
	const aktiveZiele = resticProgramm() ? zieleListe(db).filter((z) => z.aktiv) : [];
	const gesichert = aktiveZiele.map((z) => z.letzteSicherungAm?.getTime() ?? 0);

	return {
		/** Nur in der Desktop-App; null heißt: hier gibt es keine Datensicherung */
		sicherung: resticProgramm()
			? {
					...sicherungsAmpel(db),
					ziele: aktiveZiele.length,
					zuletzt: gesichert.length ? Math.min(...gesichert) || null : null
				}
			: null,
		kunden,
		todos: offen.slice(0, TODOS_AUF_UEBERSICHT),
		todosGesamt: offen.length,
		/** Heute fällig oder überfällig */
		todosFaellig: offen.filter((t) => t.faelligAm && t.faelligAm <= heute).length,
		todosUeberfaellig: offen.filter((t) => t.faelligAm && t.faelligAm < heute).length,
		kontingente: Object.fromEntries(
			[...kontingentStaende(db, firmaId, heute).values()].map((s) => [s.kundeId, s])
		),
		kontingentListe: [...kontingentStaende(db, firmaId, heute).values()]
			.filter((s) => s.kontingent !== null)
			.map((s) => ({ ...s, kundeName: namen.get(s.kundeId) ?? '' })),
		notizen: notizenListe(db, firmaId).slice(0, NOTIZEN_AUF_UEBERSICHT),
		alleTodosFuerNotizen: listeTodos(db, firmaId, { erledigteTage: null }),
		zeitraum: {
			art: zeitraum.art,
			wert: zeitraumWert(zeitraum),
			titel: zeitraumTitel(zeitraum),
			jahr: zeitraum.jahr,
			monate: monateVon(zeitraum),
			laeuft: index(zeitraum) === index(aktuell),
			zurueck: zeitraumWert(verschiebe(zeitraum, -1)),
			vor: index(vor) <= index(aktuell) ? zeitraumWert(vor) : null,
			vergleich,
			vergleichTitel: zeitraumTitel(vz),
			summen: summiere(monate, monateVon(zeitraum)),
			vergleichSummen: summiere(vMonate, monateVon(vz))
		},
		monatsWerte: monate,
		zuletzt: zuletztBearbeitet(db, firmaId, module),
		kennzahlen: {
			jahr,
			einnahmen: euer.summeEinnahmen,
			einnahmenVorjahr: vorjahr.summeEinnahmen,
			ausgaben: euer.summeAusgaben,
			gewinn: euer.gewinn,
			offenCent: rechnungen.reduce((s, r) => s + r.offenCent, 0),
			offenAnzahl: rechnungen.length,
			ueberfaellig: rechnungen.filter((r) => r.ueberfaellig).length,
			ueberfaelligCent: rechnungen
				.filter((r) => r.ueberfaellig)
				.reduce((s, r) => s + r.offenCent, 0),
			minutenMonat: zeitenMonat.reduce((s, z) => s + zaehlendeMinuten(z), 0),
			angeboteOffenCent: angeboteOffen.reduce((s, a) => s + a.summeBruttoCent, 0),
			angeboteOffenAnzahl: angeboteOffen.length,
			angeboteAbgelaufen: angebote.filter((a) => a.anzeigeStatus === 'abgelaufen').length,
			ku: kleinunternehmer
				? kleinunternehmerAmpel(vorjahr.summeEinnahmen, euer.summeEinnahmen)
				: null
		}
	};
};

export const actions = notizAktionen() satisfies Actions;
