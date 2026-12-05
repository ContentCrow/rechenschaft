/**
 * Globale Suche über alle Bereiche (Dialog im Menü). Liefert je Bereich wenige Treffer mit
 * fertig formatierten Details, damit der Dialog ohne weitere Anfragen auskommt.
 */
import type { DB } from './db/oeffnen';
import { listeKunden } from './kunden';
import { listeArtikel } from './artikel';
import { listeRechnungen } from './rechnungen';
import { listeAusgaben } from './ausgaben';
import { anlagenMitAfa } from './anlagen';
import { listeFinanzierungen } from './finanzierungen';
import { listeTodos } from './notizen';
import { listeAngebote } from './angebote';
import { notizen } from './db/schema';
import { desc, eq } from 'drizzle-orm';
import { kundenName } from '#lib/domain/kunde.js';
import { sucheIn } from '#lib/domain/listen.js';
import { formatEuro } from '#lib/domain/geld.js';
import { formatDatum } from '#lib/domain/datum.js';
import { FINANZIERUNGSARTEN, vorzeichenBetrag } from '#lib/domain/euer.js';
import { METHODEN } from '#lib/domain/afa.js';

export const MIN_SUCHLAENGE = 2;
const JE_GRUPPE = 8;

export interface Treffer {
	typ:
		| 'kunde'
		| 'rechnung'
		| 'angebot'
		| 'artikel'
		| 'ausgabe'
		| 'anlage'
		| 'finanzierung'
		| 'notiz'
		| 'todo';
	id: number;
	titel: string;
	untertitel: string;
	href: string;
	details: [string, string][];
}

export interface Gruppe {
	typ: Treffer['typ'];
	titel: string;
	ziel: string;
	treffer: Treffer[];
	weitere: number;
}

const STATUS: Record<string, string> = {
	entwurf: 'Entwurf',
	offen: 'Offen',
	bezahlt: 'Bezahlt',
	storniert: 'Storniert'
};

export function globaleSuche(db: DB, firmaId: number, q: string): Gruppe[] {
	const s = q.trim();
	if (s.length < MIN_SUCHLAENGE) return [];
	const gruppen: Gruppe[] = [];
	const gruppe = (typ: Treffer['typ'], titel: string, ziel: string, alle: Treffer[]) => {
		if (alle.length)
			gruppen.push({
				typ,
				titel,
				ziel,
				treffer: alle.slice(0, JE_GRUPPE),
				weitere: Math.max(0, alle.length - JE_GRUPPE)
			});
	};

	// Kunden (auch archivierte)
	const kunden = [
		...listeKunden(db, firmaId, { suche: s }),
		...listeKunden(db, firmaId, { suche: s, archiviert: true })
	];
	gruppe(
		'kunde',
		'Kunden',
		'Zum Kunden',
		kunden.map((k) => ({
			typ: 'kunde',
			id: k.id,
			titel: kundenName(k) + (k.archiviertAm ? ' (archiviert)' : ''),
			untertitel: `Kunden-Nr. ${k.nummer}`,
			href: `/kunden/${k.id}`,
			details: [
				['E-Mail', k.email],
				['Telefon', k.telefon || k.mobil],
				[
					'Adresse',
					[k.strasse, [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean).join('\n')
				]
			].filter(([, w]) => w) as [string, string][]
		}))
	);

	// Rechnungen: über Nummer, Kunde, Titel – und alle Rechnungen der gefundenen Kunden
	const kundenIds = new Set(kunden.map((k) => k.id));
	const alleRechnungen = listeRechnungen(db, firmaId);
	const direkt = new Set(
		sucheIn(alleRechnungen, s, (r) => [r.nummer, r.kundeName, r.titel]).map((r) => r.id)
	);
	gruppe(
		'rechnung',
		'Rechnungen',
		'Zur Rechnung',
		alleRechnungen
			.filter((r) => direkt.has(r.id) || (r.kundeId !== null && kundenIds.has(r.kundeId)))
			.map((r) => ({
				typ: 'rechnung',
				id: r.id,
				titel: r.nummer
					? `${r.typ === 'storno' ? 'Storno' : 'Rechnungs'}-Nr. ${r.nummer}`
					: 'Rechnungsentwurf',
				untertitel: r.kundeName,
				href: `/rechnungen/${r.id}`,
				details: [
					['Kunde', r.kundeName],
					['Betrag', formatEuro(r.summeBruttoCent)],
					['Rechnungsdatum', formatDatum(r.rechnungsdatum)],
					['Status', STATUS[r.status] ?? r.status],
					...(r.offenCent ? [['Offen', formatEuro(r.offenCent)] as [string, string]] : [])
				].filter(([, w]) => w) as [string, string][]
			}))
	);

	gruppe(
		'angebot',
		'Angebote',
		'Zum Angebot',
		listeAngebote(db, firmaId)
			.filter(
				(a) =>
					sucheIn([a], s, (x) => [x.nummer, x.kundeName, x.titel]).length ||
					(a.kundeId !== null && kundenIds.has(a.kundeId))
			)
			.map((a) => ({
				typ: 'angebot',
				id: a.id,
				titel: a.nummer ? `Angebot ${a.nummer}` : 'Angebotsentwurf',
				untertitel: a.kundeName,
				href: `/angebote/${a.id}`,
				details: [
					['Kunde', a.kundeName],
					['Betrag', formatEuro(a.summeBruttoCent)],
					['Angebotsdatum', formatDatum(a.angebotsdatum)],
					['Gültig bis', formatDatum(a.gueltigBis)],
					['Status', a.anzeigeStatus]
				].filter(([, w]) => w) as [string, string][]
			}))
	);

	const artikel = [
		...listeArtikel(db, firmaId, { suche: s }),
		...listeArtikel(db, firmaId, { suche: s, archiviert: true })
	];
	gruppe(
		'artikel',
		'Artikel',
		'Zum Artikel',
		artikel.map((a) => ({
			typ: 'artikel',
			id: a.id,
			titel: a.bezeichnung + (a.archiviertAm ? ' (archiviert)' : ''),
			untertitel: `Artikel-Nr. ${a.nummer}`,
			href: `/artikel/${a.id}`,
			details: [
				['Preis', formatEuro(a.preisNettoCent)],
				['Einheit', a.einheit],
				['Beschreibung', a.beschreibung]
			].filter(([, w]) => w) as [string, string][]
		}))
	);

	gruppe(
		'ausgabe',
		'Ausgaben',
		'Zur Ausgabe',
		listeAusgaben(db, firmaId, { suche: s }).map((a) => ({
			typ: 'ausgabe',
			id: a.id,
			titel: a.empfaenger || a.beschreibung || '–',
			untertitel: `Beleg-Nr. ${a.nummer}`,
			href: `/ausgaben/${a.id}`,
			details: [
				['Beschreibung', a.beschreibung],
				['Betrag', formatEuro(a.betragBruttoCent)],
				['Belegdatum', formatDatum(a.belegdatum)],
				['Bezahlt', a.zahlungsdatum ? formatDatum(a.zahlungsdatum) : 'offen'],
				['Belege', a.belege ? `${a.belege} Datei(en)` : '']
			].filter(([, w]) => w) as [string, string][]
		}))
	);

	gruppe(
		'anlage',
		'Anlagen',
		'Zur Anlage',
		anlagenMitAfa(db, firmaId, new Date().getFullYear(), s).map((a) => ({
			typ: 'anlage',
			id: a.id,
			titel: a.bezeichnung,
			untertitel: `angeschafft ${formatDatum(a.anschaffungsdatum)}`,
			href: `/anlagen/${a.id}`,
			details: [
				['Anschaffungskosten', formatEuro(a.anschaffungskostenCent)],
				['Abschreibung', METHODEN[a.methode].titel],
				['Restwert', formatEuro(a.restwert)]
			]
		}))
	);

	gruppe(
		'finanzierung',
		'Finanzierungen',
		'Zur Finanzierung',
		sucheIn(listeFinanzierungen(db, firmaId), s, (f) => [
			FINANZIERUNGSARTEN[f.art].titel,
			f.beschreibung,
			formatDatum(f.datum)
		]).map((f) => ({
			typ: 'finanzierung',
			id: f.id,
			titel: FINANZIERUNGSARTEN[f.art].titel,
			untertitel: formatDatum(f.datum),
			href: `/finanzierungen/${f.id}`,
			details: [
				['Betrag', formatEuro(vorzeichenBetrag(f.art, f.betragCent))],
				['Beschreibung', f.beschreibung]
			].filter(([, w]) => w) as [string, string][]
		}))
	);
	// Notizen (Volltext) und To-dos
	const kundenNamen = new Map(
		listeKunden(db, firmaId)
			.concat(listeKunden(db, firmaId, { archiviert: true }))
			.map((k) => [k.id, kundenName(k)])
	);
	const notizTreffer = sucheIn(
		db
			.select()
			.from(notizen)
			.where(eq(notizen.firmaId, firmaId))
			.orderBy(desc(notizen.datum))
			.all(),
		s,
		(n) => [n.text, n.kundeId ? kundenNamen.get(n.kundeId) : '']
	);
	gruppe(
		'notiz',
		'Notizen',
		'Zur Notiz',
		notizTreffer.map((n) => ({
			typ: 'notiz',
			id: n.id,
			titel: n.text.split('\n')[0].slice(0, 80),
			untertitel: `${formatDatum(n.datum)}${n.kundeId ? ` · ${kundenNamen.get(n.kundeId) ?? ''}` : ''}`,
			href: n.kundeId ? `/notizen?kunde=${n.kundeId}#notiz-${n.id}` : '/notizen',
			details: [
				['Datum', formatDatum(n.datum)],
				['Kunde', n.kundeId ? (kundenNamen.get(n.kundeId) ?? '') : ''],
				['Notiz', n.text]
			].filter(([, w]) => w) as [string, string][]
		}))
	);
	gruppe(
		'todo',
		'To-dos',
		'Zu den To-dos',
		sucheIn(listeTodos(db, firmaId, { erledigteTage: 365 }), s, (t) => [
			t.titel,
			t.beschreibung,
			t.kundeName
		]).map((t) => ({
			typ: 'todo',
			id: t.id,
			titel: t.titel,
			untertitel: [
				t.kundeName,
				t.status === 'erledigt' ? 'erledigt' : t.status === 'in_arbeit' ? 'in Arbeit' : 'offen'
			]
				.filter(Boolean)
				.join(' · '),
			href: t.kundeId ? `/kunden/${t.kundeId}?tab=todos` : '/todos',
			details: [
				['Fällig', formatDatum(t.faelligAm)],
				['Beschreibung', t.beschreibung]
			].filter(([, w]) => w) as [string, string][]
		}))
	);
	return gruppen;
}
