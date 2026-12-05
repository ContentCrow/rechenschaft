import { and, asc, desc, eq, gte, isNull, or } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { firmen, steuerstatus } from './db/schema';
import { heuteIso } from '#lib/domain/datum.js';

export function holeFirma(db: DB, firmaId: number) {
	const f = db.select().from(firmen).where(eq(firmen.id, firmaId)).get();
	if (!f) throw new Error('Firma fehlt');
	return f;
}

export function steuerstatusListe(db: DB, firmaId: number) {
	return db
		.select()
		.from(steuerstatus)
		.where(eq(steuerstatus.firmaId, firmaId))
		.orderBy(asc(steuerstatus.gueltigAb))
		.all();
}

export function istKleinunternehmerHeute(db: DB, firmaId: number, datum = heuteIso()) {
	const s = db
		.select()
		.from(steuerstatus)
		.where(
			and(
				eq(steuerstatus.firmaId, firmaId),
				or(isNull(steuerstatus.gueltigBis), gte(steuerstatus.gueltigBis, datum))
			)
		)
		.orderBy(desc(steuerstatus.gueltigAb))
		.all()
		.find((x) => x.gueltigAb <= datum);
	return s?.art === 'kleinunternehmer';
}
