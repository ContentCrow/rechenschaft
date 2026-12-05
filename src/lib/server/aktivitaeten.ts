import { and, desc, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { aktivitaeten } from './db/schema';

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];

export function protokolliere(
	db: DB | Tx,
	a: {
		firmaId: number;
		bezugTyp: 'rechnung' | 'kunde' | 'artikel' | 'ausgabe' | 'anlage' | 'finanzierung';
		bezugId: number;
		text: string;
		typ?: string;
		nutzerId?: number | null;
	}
) {
	db.insert(aktivitaeten)
		.values({ typ: 'system', nutzerId: null, ...a })
		.run();
}

export function aktivitaetenZu(
	db: DB,
	firmaId: number,
	bezugTyp: 'rechnung' | 'kunde' | 'ausgabe' | 'anlage' | 'finanzierung',
	bezugId: number
) {
	return db
		.select()
		.from(aktivitaeten)
		.where(
			and(
				eq(aktivitaeten.firmaId, firmaId),
				eq(aktivitaeten.bezugTyp, bezugTyp),
				eq(aktivitaeten.bezugId, bezugId)
			)
		)
		.orderBy(desc(aktivitaeten.erstelltAm), desc(aktivitaeten.id))
		.all();
}
