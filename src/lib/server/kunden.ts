import { and, asc, count, eq, isNotNull, isNull, like, or } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { angebote, kunden, rechnungen, vereinbarungen, zahlungsbedingungen } from './db/schema';
import type { KundenWerte } from '#lib/domain/kunde.js';
import { zieheZaehlerNach } from './nummern';

export function listeKunden(
	db: DB,
	firmaId: number,
	opts: { suche?: string; archiviert?: boolean } = {}
) {
	const bedingungen = [
		eq(kunden.firmaId, firmaId),
		opts.archiviert ? isNotNull(kunden.archiviertAm) : isNull(kunden.archiviertAm)
	];
	const q = opts.suche?.trim();
	if (q) {
		const m = `%${q}%`;
		bedingungen.push(
			or(
				like(kunden.nummer, m),
				like(kunden.firmenname, m),
				like(kunden.vorname, m),
				like(kunden.nachname, m),
				like(kunden.ort, m),
				like(kunden.plz, m),
				like(kunden.strasse, m),
				like(kunden.email, m),
				like(kunden.telefon, m),
				like(kunden.mobil, m)
			)!
		);
	}
	return db
		.select()
		.from(kunden)
		.where(and(...bedingungen))
		.orderBy(asc(kunden.nummer))
		.all();
}

export function holeKunde(db: DB, firmaId: number, id: number) {
	return db
		.select()
		.from(kunden)
		.where(and(eq(kunden.firmaId, firmaId), eq(kunden.id, id)))
		.get();
}

export function anzahlRechnungen(db: DB, kundeId: number) {
	return (
		db.select({ n: count() }).from(rechnungen).where(eq(rechnungen.kundeId, kundeId)).get()?.n ?? 0
	);
}

export function zahlungsbedingungenListe(db: DB, firmaId: number) {
	return db
		.select()
		.from(zahlungsbedingungen)
		.where(eq(zahlungsbedingungen.firmaId, firmaId))
		.all();
}

export class NummerVergebenFehler extends Error {}

/** Legt an (id = null) oder aktualisiert. Prüft Eindeutigkeit der Nummer. */
export function speichereKunde(db: DB, firmaId: number, id: number | null, w: KundenWerte) {
	return db.transaction((tx) => {
		const konflikt = tx
			.select({ id: kunden.id })
			.from(kunden)
			.where(and(eq(kunden.firmaId, firmaId), eq(kunden.nummer, w.nummer)))
			.get();
		if (konflikt && konflikt.id !== id)
			throw new NummerVergebenFehler(`Kundennummer ${w.nummer} ist bereits vergeben.`);
		let gespeichert;
		if (id === null) {
			gespeichert = tx
				.insert(kunden)
				.values({ ...w, firmaId })
				.returning()
				.get();
		} else {
			gespeichert = tx
				.update(kunden)
				.set({ ...w, geaendertAm: new Date() })
				.where(and(eq(kunden.firmaId, firmaId), eq(kunden.id, id)))
				.returning()
				.get();
		}
		zieheZaehlerNach(tx, firmaId, 'kunde', w.nummer);
		return gespeichert;
	});
}

export function archiviereKunde(db: DB, firmaId: number, id: number, archivieren: boolean) {
	db.update(kunden)
		.set({ archiviertAm: archivieren ? new Date() : null })
		.where(and(eq(kunden.firmaId, firmaId), eq(kunden.id, id)))
		.run();
}

/** Löschen nur, wenn weder Rechnung noch Angebot auf den Kunden verweist – sonst archivieren. */
export function loescheKunde(db: DB, firmaId: number, id: number) {
	if (anzahlRechnungen(db, id) > 0)
		throw new Error('Kunde hat Rechnungen und kann nur archiviert werden.');
	const mitAngebot = db.select({ n: count() }).from(angebote).where(eq(angebote.kundeId, id)).get()!
		.n;
	if (mitAngebot > 0) throw new Error('Kunde hat Angebote und kann nur archiviert werden.');
	const alsEmpfaenger = db
		.select({ n: count() })
		.from(vereinbarungen)
		.where(eq(vereinbarungen.rechnungsempfaengerId, id))
		.get()!.n;
	if (alsEmpfaenger > 0)
		throw new Error(
			'Kunde ist Rechnungsempfänger in Vereinbarungen anderer Kunden und kann nur archiviert werden.'
		);
	db.delete(kunden)
		.where(and(eq(kunden.firmaId, firmaId), eq(kunden.id, id)))
		.run();
}
