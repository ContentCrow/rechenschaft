import { randomUUID } from 'node:crypto';
import { arch, platform, release } from 'node:os';
import { eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { firmen } from './db/schema';
import { anonymisierer, bekannteAngaben, type Bekannt } from './anonymisieren';
import { leseProtokoll, protokollAlsText } from './protokoll';
import { APP_BAU, APP_VERSION } from './version';

/**
 * „Fehler melden“ und „Funktion vorschlagen“ (ADR 0010): Die Meldung geht nur auf Knopfdruck und
 * nur an rechenschaft.org, das sie per E-Mail an das Projekt weiterleitet. Mitgeschickt wird nur,
 * was für die Fehlersuche nötig ist (Version, System, Fehlerprotokoll der letzten 30 Tage) – und
 * auch das erst nach der Anonymisierung (anonymisieren.ts). Die Vorschau zeigt genau diesen Stand,
 * auch den eigenen Text. Der Filter kennt nur Stammdaten und übliche Muster – prüfen muss die Person.
 */
export const RUECKMELDUNG_URL =
	process.env.RECHENSCHAFT_RUECKMELDUNG_URL || 'https://rechenschaft.org/api/rueckmeldung.php';
export const RUECKMELDUNG_EMAIL = 'info@rechenschaft.org';

export type Art = 'fehler' | 'vorschlag';
export const GRENZEN = { text: 5000, kontext: 3000, kontakt: 254, protokoll: 200_000 };

export type Eingabe = {
	art: Art;
	text: string;
	kontext: string;
	kontakt: string;
	mitDaten: boolean;
	/** Letzter Protokolleintrag der Vorschau (gesendet wird genau dieser Stand) */
	bis?: number;
	/** Kennung der Meldung: Ein erneuter Versuch nach Zeitüberschreitung erzeugt keine zweite E-Mail */
	id: string;
};

export type Meldung = {
	format: 1;
	id: string;
	art: Art;
	app: string;
	text: string;
	kontext: string;
	kontakt: string;
	system?: Record<string, string>;
	protokoll?: string;
};

export function leseEingabe(f: FormData): { eingabe: Eingabe; fehler?: string } {
	const wert = (n: string) => String(f.get(n) ?? '').trim();
	const eingabe: Eingabe = {
		art: wert('art') === 'vorschlag' ? 'vorschlag' : 'fehler',
		text: wert('text'),
		kontext: wert('kontext'),
		kontakt: wert('kontakt'),
		mitDaten: f.get('mitDaten') === 'on',
		bis: /^\d+$/.test(wert('bis')) ? Number(wert('bis')) : undefined,
		id: /^[0-9a-f-]{36}$/.test(wert('id')) ? wert('id') : randomUUID()
	};
	const fehler =
		eingabe.text.length < 10
			? eingabe.art === 'fehler'
				? 'Bitte beschreibe kurz, was passiert ist (mindestens 10 Zeichen).'
				: 'Bitte beschreibe kurz deinen Vorschlag (mindestens 10 Zeichen).'
			: eingabe.text.length > GRENZEN.text || eingabe.kontext.length > GRENZEN.kontext
				? 'Der Text ist zu lang. Bitte fasse dich etwas kürzer.'
				: eingabe.kontakt &&
					  (eingabe.kontakt.length > GRENZEN.kontakt ||
							!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(eingabe.kontakt))
					? 'Die E-Mail-Adresse sieht nicht gültig aus.'
					: undefined;
	return { eingabe, fehler };
}

/** Von der Desktop-Hülle (desktop/main.mjs): Systemangaben und Werte, die nie hinaus dürfen */
type SystemHook = () => { angaben: Record<string, string>; geheim: string[] };
const desktopSystem = () =>
	(globalThis as { __rechenschaftSystem?: SystemHook }).__rechenschaftSystem?.();

/** Nur, was für die Fehlersuche zählt – keine Geschäftsdaten, keine Zählungen von Kunden o. Ä. */
export function systemdaten(
	db: DB,
	firmaId: number
): { angaben: Record<string, string>; geheim: string[] } {
	const huelle = desktopSystem();
	const angaben: Record<string, string> = {
		App: `Rechenschaft ${APP_VERSION}`,
		...(APP_BAU && { Build: APP_BAU }),
		...(huelle?.angaben ?? {
			Betrieb: 'Entwicklung (Browser)',
			Betriebssystem: `${platform()} ${release()}`,
			Architektur: arch(),
			Node: process.versions.node
		})
	};
	try {
		const n = db.$client.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get() as {
			n: number;
		};
		angaben['Datenbank-Stand'] = `${n.n} Migrationen`;
	} catch {
		angaben['Datenbank-Stand'] = 'unbekannt';
	}
	const aus = db
		.select({ m: firmen.deaktivierteModule })
		.from(firmen)
		.where(eq(firmen.id, firmaId))
		.get()?.m;
	angaben['Abgeschaltete Funktionen'] = aus?.length ? aus.join(', ') : 'keine';
	return { angaben, geheim: huelle?.geheim ?? [] };
}

/** Anonymisierte Vorschau: genau das, was bei „mit Daten“ mitgeht */
export function vorschau(db: DB, firmaId: number, bisId?: number) {
	const { angaben, anonym } = vorbereiten(db, firmaId);
	const zeilen = leseProtokoll(db, { bisId });
	return {
		system: Object.fromEntries(Object.entries(angaben).map(([k, v]) => [k, anonym(v)])),
		protokoll: anonym(protokollAlsText(zeilen)).slice(-GRENZEN.protokoll),
		eintraege: zeilen.length,
		bis: zeilen.at(-1)?.id ?? 0
	};
}

/** Eigener Text nach dem Filter, für die Vorschau vor dem Senden */
export function anonymerText(db: DB, firmaId: number, e: { text: string; kontext: string }) {
	const { anonym } = vorbereiten(db, firmaId);
	return { text: anonym(e.text), kontext: anonym(e.kontext) };
}

function vorbereiten(db: DB, firmaId: number) {
	const { angaben, geheim } = systemdaten(db, firmaId);
	const bekannt: Bekannt[] = [
		...geheim.map((wert) => ({ wert, art: 'Rechner' })),
		...bekannteAngaben(db, firmaId)
	];
	return { angaben, geheim, anonym: anonymisierer(bekannt) };
}

export function baueMeldung(db: DB, firmaId: number, e: Eingabe): Meldung {
	const { anonym } = vorbereiten(db, firmaId);
	const meldung: Meldung = {
		format: 1,
		id: e.id,
		art: e.art,
		app: APP_VERSION,
		// Auch der eigene Text: Namen aus den Stammdaten werden ersetzt (die Seite sagt das)
		text: anonym(e.text),
		kontext: anonym(e.kontext),
		// Die Adresse für Rückfragen gibt die Person bewusst an – sie bleibt stehen
		kontakt: e.kontakt
	};
	if (e.art === 'fehler' && e.mitDaten) {
		const v = vorschau(db, firmaId, e.bis ?? 0);
		meldung.system = v.system;
		meldung.protokoll = v.protokoll;
	}
	return meldung;
}

type Abruf = (url: string, init: RequestInit) => Promise<Response>;
/** Desktop: über den Netzwerkstack von Chromium (Proxy-Einstellungen des Systems), sonst fetch */
const standardAbruf = (): Abruf =>
	(globalThis as { __rechenschaftAbruf?: Abruf }).__rechenschaftAbruf ?? fetch;

export async function sendeMeldung(
	meldung: Meldung,
	abruf: Abruf = standardAbruf(),
	zeitlimitMs = 20_000
): Promise<{ ok: true } | { ok: false; fehler: string }> {
	try {
		const antwort = await abruf(RUECKMELDUNG_URL, {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json' },
			body: JSON.stringify(meldung),
			signal: AbortSignal.timeout(zeitlimitMs)
		});
		const daten = (await antwort.json().catch(() => null)) as {
			ok?: boolean;
			fehler?: string;
		} | null;
		if (antwort.ok && daten?.ok) return { ok: true };
		return {
			ok: false,
			fehler:
				daten?.fehler ??
				(antwort.status === 429
					? 'Gerade wurden zu viele Meldungen gesendet. Bitte versuche es später noch einmal.'
					: `Der Empfang hat nicht geklappt (Status ${antwort.status}).`)
		};
	} catch (e) {
		const zeit = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
		return {
			ok: false,
			fehler: zeit
				? 'rechenschaft.org hat nicht rechtzeitig geantwortet.'
				: 'rechenschaft.org ist nicht erreichbar. Besteht eine Internetverbindung?'
		};
	}
}

/** Als Textdatei, wenn das Senden nicht klappt: zum Anhängen an eine E-Mail */
export function meldungAlsText(m: Meldung): string {
	const teile = [
		`Rechenschaft – ${m.art === 'fehler' ? 'Fehlermeldung' : 'Vorschlag'}`,
		`Bitte an ${RUECKMELDUNG_EMAIL} senden.`,
		'',
		m.art === 'fehler' ? 'Was ist passiert?' : 'Was fehlt?',
		m.text,
		''
	];
	if (m.kontext)
		teile.push(
			m.art === 'fehler' ? 'Was hast du davor gemacht?' : 'Wofür brauchst du es?',
			m.kontext,
			''
		);
	if (m.kontakt) teile.push(`Rückfragen an: ${m.kontakt}`, '');
	if (m.system)
		teile.push('System', ...Object.entries(m.system).map(([k, v]) => `  ${k}: ${v}`), '');
	if (m.protokoll !== undefined) teile.push('Fehlerprotokoll', m.protokoll || '(keine Einträge)');
	return teile.join('\n');
}
