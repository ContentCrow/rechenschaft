import { and, count, desc, eq, isNotNull } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import {
	firmen,
	kunden,
	nummernkreise,
	rechnungen,
	textbausteine,
	vorlagen,
	zahlungsbedingungen
} from './db/schema';

export const FIRMEN_FELDER = [
	'name',
	'inhaberVorname',
	'inhaberNachname',
	'strasse',
	'plz',
	'ort',
	'land',
	'email',
	'telefon',
	'website',
	'steuernummer',
	'ustIdnr',
	'bankName',
	'iban',
	'bic'
] as const;

/** Prüft eine IBAN mit der Modulo-97-Prüfziffer. */
export function istGueltigeIban(iban: string): boolean {
	const s = iban.replace(/\s/g, '').toUpperCase();
	if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
	const umgestellt = s.slice(4) + s.slice(0, 4);
	const ziffern = umgestellt.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
	let rest = 0;
	for (const z of ziffern) rest = (rest * 10 + Number(z)) % 97;
	return rest === 1;
}

export function formatIban(iban: string): string {
	return iban
		.replace(/\s/g, '')
		.toUpperCase()
		.replace(/(.{4})/g, '$1 ')
		.trim();
}

export function validiereFirma(e: Record<string, string | undefined>) {
	const w = Object.fromEntries(FIRMEN_FELDER.map((f) => [f, (e[f] ?? '').trim()])) as Record<
		(typeof FIRMEN_FELDER)[number],
		string
	>;
	const fehler: Record<string, string> = {};
	if (!w.name) fehler.name = 'Firmenname fehlt.';
	w.land = (w.land || 'DE').toUpperCase();
	if (w.iban) {
		if (!istGueltigeIban(w.iban)) fehler.iban = 'IBAN ist ungültig (Prüfziffer stimmt nicht).';
		else w.iban = formatIban(w.iban);
	}
	w.bic = w.bic.replace(/\s/g, '').toUpperCase();
	if (w.bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(w.bic)) fehler.bic = 'BIC ist ungültig.';
	if (w.ustIdnr) w.ustIdnr = w.ustIdnr.replace(/\s/g, '').toUpperCase();
	return { werte: w, fehler, ok: Object.keys(fehler).length === 0 };
}

export function speichereFirma(
	db: DB,
	firmaId: number,
	w: ReturnType<typeof validiereFirma>['werte']
) {
	db.update(firmen)
		.set({ ...w, geaendertAm: new Date() })
		.where(eq(firmen.id, firmaId))
		.run();
}

export function nummernkreiseListe(db: DB, firmaId: number) {
	const reihenfolge = ['rechnung', 'angebot', 'kunde', 'artikel', 'ausgabe'];
	return db
		.select()
		.from(nummernkreise)
		.where(eq(nummernkreise.firmaId, firmaId))
		.all()
		.sort((a, b) => reihenfolge.indexOf(a.dokumenttyp) - reihenfolge.indexOf(b.dokumenttyp));
}

export function anzahlAbgeschlosseneRechnungen(db: DB, firmaId: number) {
	return (
		db
			.select({ n: count() })
			.from(rechnungen)
			.where(and(eq(rechnungen.firmaId, firmaId), isNotNull(rechnungen.nummer)))
			.get()?.n ?? 0
	);
}

export function textbausteineListe(db: DB, firmaId: number) {
	return db.select().from(textbausteine).where(eq(textbausteine.firmaId, firmaId)).all();
}

export function zahlungsbedingungenAlle(db: DB, firmaId: number) {
	return db
		.select()
		.from(zahlungsbedingungen)
		.where(eq(zahlungsbedingungen.firmaId, firmaId))
		.all();
}

/** Wie oft eine Zahlungsbedingung verwendet wird (Kunden + Rechnungen) – nur unbenutzte dürfen gelöscht werden. */
export function verwendungZahlungsbedingung(db: DB, id: number) {
	const k =
		db.select({ n: count() }).from(kunden).where(eq(kunden.zahlungsbedingungId, id)).get()?.n ?? 0;
	const r =
		db.select({ n: count() }).from(rechnungen).where(eq(rechnungen.zahlungsbedingungId, id)).get()
			?.n ?? 0;
	return k + r;
}

/** Vorlagen werden nie geändert: jede Änderung erzeugt eine neue Version (alte Rechnungen behalten ihre). */
export function neueVorlagenVersion(
	db: DB,
	firmaId: number,
	aendern: (k: Record<string, unknown>) => Record<string, unknown>
) {
	const aktuell = db
		.select()
		.from(vorlagen)
		.where(eq(vorlagen.firmaId, firmaId))
		.orderBy(desc(vorlagen.version))
		.get();
	if (!aktuell) throw new Error('Keine Vorlage vorhanden');
	const konfiguration = aendern(structuredClone(aktuell.konfiguration as Record<string, unknown>));
	return db
		.insert(vorlagen)
		.values({ firmaId, version: aktuell.version + 1, konfiguration })
		.returning()
		.get();
}

export function aktuelleVorlagenKonfiguration(db: DB, firmaId: number) {
	return db
		.select()
		.from(vorlagen)
		.where(eq(vorlagen.firmaId, firmaId))
		.orderBy(desc(vorlagen.version))
		.get()?.konfiguration as
		| {
				kopf: { art: string; text: string; logoDateiId: number | null };
				unterschriftDateiId?: number | null;
		  }
		| undefined;
}
