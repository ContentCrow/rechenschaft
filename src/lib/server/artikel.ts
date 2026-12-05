import { and, asc, count, eq, isNotNull, isNull, like, or } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { artikel, einheiten, positionen } from './db/schema';
import type { ArtikelWerte } from '#lib/domain/artikel.js';
import { zieheZaehlerNach } from './nummern';
import { NummerVergebenFehler } from './kunden';

export function listeArtikel(
	db: DB,
	firmaId: number,
	opts: { suche?: string; archiviert?: boolean } = {}
) {
	const b = [
		eq(artikel.firmaId, firmaId),
		opts.archiviert ? isNotNull(artikel.archiviertAm) : isNull(artikel.archiviertAm)
	];
	if (opts.suche?.trim()) {
		const m = `%${opts.suche.trim()}%`;
		b.push(
			or(like(artikel.nummer, m), like(artikel.bezeichnung, m), like(artikel.beschreibung, m))!
		);
	}
	return db
		.select({ a: artikel, einheit: einheiten.name })
		.from(artikel)
		.leftJoin(einheiten, eq(artikel.einheitId, einheiten.id))
		.where(and(...b))
		.orderBy(asc(artikel.bezeichnung))
		.all()
		.map((z) => ({ ...z.a, einheit: z.einheit ?? '' }));
}

export function holeArtikel(db: DB, firmaId: number, id: number) {
	return db
		.select()
		.from(artikel)
		.where(and(eq(artikel.firmaId, firmaId), eq(artikel.id, id)))
		.get();
}

export function einheitenListe(db: DB, firmaId: number) {
	return db
		.select()
		.from(einheiten)
		.where(eq(einheiten.firmaId, firmaId))
		.orderBy(asc(einheiten.sortierung))
		.all();
}

export function speichereArtikel(db: DB, firmaId: number, id: number | null, w: ArtikelWerte) {
	return db.transaction((tx) => {
		const k = tx
			.select({ id: artikel.id })
			.from(artikel)
			.where(and(eq(artikel.firmaId, firmaId), eq(artikel.nummer, w.nummer)))
			.get();
		if (k && k.id !== id)
			throw new NummerVergebenFehler(`Artikelnummer ${w.nummer} ist bereits vergeben.`);
		const a =
			id === null
				? tx
						.insert(artikel)
						.values({ ...w, firmaId })
						.returning()
						.get()
				: tx
						.update(artikel)
						.set({ ...w, geaendertAm: new Date() })
						.where(and(eq(artikel.firmaId, firmaId), eq(artikel.id, id)))
						.returning()
						.get();
		zieheZaehlerNach(tx, firmaId, 'artikel', w.nummer);
		return a;
	});
}

export function archiviereArtikel(db: DB, firmaId: number, id: number, an: boolean) {
	db.update(artikel)
		.set({ archiviertAm: an ? new Date() : null })
		.where(and(eq(artikel.firmaId, firmaId), eq(artikel.id, id)))
		.run();
}

export function loescheArtikel(db: DB, firmaId: number, id: number) {
	const n =
		db.select({ n: count() }).from(positionen).where(eq(positionen.artikelId, id)).get()?.n ?? 0;
	if (n > 0)
		throw new Error('Artikel wird in Rechnungen verwendet und kann nur archiviert werden.');
	db.delete(artikel)
		.where(and(eq(artikel.firmaId, firmaId), eq(artikel.id, id)))
		.run();
}
