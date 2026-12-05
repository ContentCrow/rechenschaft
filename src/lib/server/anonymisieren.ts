import { eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { ansprechpartner, ausgaben, firmen, kunden, nutzer } from './db/schema';

/**
 * Anonymisierung für „Fehler melden“: Bevor Protokoll, Systemdaten und Text die App verlassen,
 * werden persönliche Angaben ersetzt – zuerst alles, was die App selbst kennt (Stammdaten der
 * Firma, Kunden, Ansprechpartner, Zahlungsempfänger, Benutzername des Rechners), dann allgemeine
 * Muster (E-Mail, IBAN, Telefon, Steuernummer, USt-IdNr., Benutzerordner in Pfaden).
 * Ersetzt wird durch einen Platzhalter mit der Art, z. B. ‹Kunde›, damit der Ablauf lesbar bleibt.
 */
export type Bekannt = { wert: string; art: string };

/** Werte, die zu allgemein sind, um sie zu ersetzen (würden Fehlertexte zerstören) */
const ZU_ALLGEMEIN = new Set(['de', 'demo', 'nutzer', 'firma', 'kunde', 'test', 'admin', 'user']);

export function bekannteAngaben(db: DB, firmaId: number, zusaetzlich: Bekannt[] = []): Bekannt[] {
	const liste: Bekannt[] = [...zusaetzlich];
	const dazu = (art: string, ...werte: (string | null | undefined)[]) => {
		for (const w of werte) if (w) liste.push({ wert: w, art });
	};
	const f = db.select().from(firmen).where(eq(firmen.id, firmaId)).get();
	if (f) {
		dazu('Firma', f.name);
		dazu('Name', f.inhaberVorname, f.inhaberNachname, `${f.inhaberVorname} ${f.inhaberNachname}`);
		dazu('Adresse', f.strasse, f.ort);
		dazu('E-Mail', f.email);
		dazu('Telefon', f.telefon);
		dazu('Website', ohneProtokoll(f.website));
		dazu('Steuernummer', f.steuernummer);
		dazu('USt-IdNr', f.ustIdnr);
		dazu('Bank', f.iban, f.bic);
	}
	for (const n of db
		.select({ name: nutzer.name, email: nutzer.email })
		.from(nutzer)
		.where(eq(nutzer.firmaId, firmaId))
		.all()) {
		dazu('Name', n.name);
		dazu('E-Mail', n.email);
	}
	for (const k of db.select().from(kunden).where(eq(kunden.firmaId, firmaId)).all()) {
		dazu(
			'Kunde',
			k.firmenname,
			k.namenszusatz,
			`${k.vorname} ${k.nachname}`,
			k.vorname,
			k.nachname
		);
		dazu('Adresse', k.strasse, k.ort);
		dazu('E-Mail', k.email);
		dazu('Telefon', k.telefon, k.telefon2, k.mobil, k.fax);
		dazu('Website', ohneProtokoll(k.website));
		dazu('USt-IdNr', k.ustIdnr);
		dazu('Leitweg-ID', k.leitwegId);
	}
	for (const a of db
		.select({
			vorname: ansprechpartner.vorname,
			nachname: ansprechpartner.nachname,
			email: ansprechpartner.email,
			telefon: ansprechpartner.telefon,
			mobil: ansprechpartner.mobil
		})
		.from(ansprechpartner)
		.innerJoin(kunden, eq(ansprechpartner.kundeId, kunden.id))
		.where(eq(kunden.firmaId, firmaId))
		.all()) {
		dazu('Name', `${a.vorname} ${a.nachname}`, a.vorname, a.nachname);
		dazu('E-Mail', a.email);
		dazu('Telefon', a.telefon, a.mobil);
	}
	for (const a of db
		.selectDistinct({ empfaenger: ausgaben.empfaenger })
		.from(ausgaben)
		.where(eq(ausgaben.firmaId, firmaId))
		.all())
		dazu('Empfänger', a.empfaenger);
	return liste;
}

const ohneProtokoll = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
const regexText = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Leerraum im Wert passt auf beliebigen Leerraum im Text (z. B. IBAN in Vierergruppen) */
const muster = (s: string) => regexText(s).replace(/\s+/g, '\\s*');

/** Bekannte Werte als Regex-Blöcke, längste zuerst (sonst ersetzt „Muster“ vor „Erika Muster“) */
const schluesselVon = (s: string) => s.toLowerCase().replace(/\s+/g, '');

function bekannteMuster(bekannt: Bekannt[]) {
	const art = new Map<string, string>();
	const werte: string[] = [];
	for (const { wert, art: a } of bekannt) {
		const w = wert.trim().replace(/\s+/g, ' ');
		const schluessel = schluesselVon(w);
		if (w.length < 3 || ZU_ALLGEMEIN.has(w.toLowerCase()) || /^\d{1,5}$/.test(w)) continue;
		if (art.has(schluessel)) continue;
		art.set(schluessel, a);
		werte.push(w);
	}
	werte.sort((a, b) => b.length - a.length);
	const bloecke: RegExp[] = [];
	for (let i = 0; i < werte.length; i += 200) {
		const teil = werte
			.slice(i, i + 200)
			.map(muster)
			.join('|');
		// Ganze Wörter: „Ulm“ nicht in „Ulmer“ – Unicode-Buchstaben und Ziffern als Grenze
		bloecke.push(new RegExp(`(?<![\\p{L}\\p{N}])(?:${teil})(?![\\p{L}\\p{N}])`, 'giu'));
	}
	return { bloecke, art };
}

const ALLGEMEIN: [RegExp, string | ((treffer: string, ...gruppen: string[]) => string)][] = [
	// Benutzerordner in Pfaden (Windows, macOS, Linux; auch file:///C:/Users/…)
	[/([A-Za-z]:[\\/]+(?:Users|Benutzer|Documents and Settings)[\\/]+)[^\\/\s"'`]+/gi, '$1‹Nutzer›'],
	[/(\/(?:home|Users)\/)[^/\s"'`]+/g, '$1‹Nutzer›'],
	[/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, '‹E-Mail›'],
	[/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){11,30}\b/g, '‹IBAN›'],
	[/\b(?:DE\d{9}|ATU\d{8}|CHE[-\s]?\d{3}\.?\d{3}\.?\d{3})\b/g, '‹USt-IdNr›'],
	[/\b\d{2,3}\/\d{3,4}\/\d{4,5}\b/g, '‹Steuernummer›'],
	// Telefon: beginnt mit + oder 0, mindestens 7 Ziffern; nicht mitten in Zahlen, Zeiten oder Pfaden
	[
		/(?<![\w.:/-])(?:\+\d{1,3}|0)[\s/-]?(?:\(0\)\s?)?\d{2,5}(?:[\s/-]?\d{2,}){1,4}(?![\w.:/])/g,
		(t) => ((t.match(/\d/g)?.length ?? 0) >= 7 ? '‹Telefon›' : t)
	]
];

/** Ersetzt bekannte Angaben und allgemeine Muster. Erzeugt die Muster einmal je Aufruf von `anonymisierer`. */
export function anonymisierer(bekannt: Bekannt[]) {
	const { bloecke, art } = bekannteMuster(bekannt);
	return (text: string) => {
		let t = text;
		for (const b of bloecke)
			t = t.replace(b, (treffer) => `‹${art.get(schluesselVon(treffer)) ?? 'Angabe'}›`);
		for (const [r, ersatz] of ALLGEMEIN)
			t = typeof ersatz === 'string' ? t.replace(r, ersatz) : t.replace(r, ersatz);
		return t;
	};
}

export const anonymisiere = (text: string, bekannt: Bekannt[]) => anonymisierer(bekannt)(text);
