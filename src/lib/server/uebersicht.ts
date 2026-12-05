import { desc, eq } from 'drizzle-orm';
import type { ResolvedPathname } from '$app/types';
import type { DB } from './db/oeffnen';
import { angebote, ausgaben, kunden, rechnungen } from './db/schema';
import { kundenName } from '#lib/domain/kunde.js';
import type { Modul } from '#lib/domain/module.js';

export interface ZuletztEintrag {
	art: 'rechnung' | 'angebot' | 'kunde' | 'ausgabe';
	/** Absoluter App-Pfad, gegen die Routen typgeprüft. */
	href: ResolvedPathname;
	titel: string;
	zusatz: string;
	geaendertAm: number;
}

/** Zuletzt angelegte oder geänderte Rechnungen, Angebote, Kunden und Ausgaben, neueste zuerst. */
export function zuletztBearbeitet(
	db: DB,
	firmaId: number,
	module: Partial<Record<Modul, boolean>>,
	anzahl = 8
): ZuletztEintrag[] {
	const namen = new Map(
		db
			.select()
			.from(kunden)
			.where(eq(kunden.firmaId, firmaId))
			.all()
			.map((k) => [k.id, kundenName(k)])
	);
	const liste: ZuletztEintrag[] = [];
	for (const r of db
		.select()
		.from(rechnungen)
		.where(eq(rechnungen.firmaId, firmaId))
		.orderBy(desc(rechnungen.geaendertAm))
		.limit(anzahl)
		.all())
		liste.push({
			art: 'rechnung',
			href: `/rechnungen/${r.id}`,
			titel: r.nummer ? `${r.typ === 'storno' ? 'Storno ' : ''}${r.nummer}` : 'Entwurf',
			zusatz: (r.kundeId && namen.get(r.kundeId)) || '',
			geaendertAm: r.geaendertAm.getTime()
		});
	if (module.angebote !== false)
		for (const a of db
			.select()
			.from(angebote)
			.where(eq(angebote.firmaId, firmaId))
			.orderBy(desc(angebote.geaendertAm))
			.limit(anzahl)
			.all())
			liste.push({
				art: 'angebot',
				href: `/angebote/${a.id}`,
				titel: a.nummer ?? 'Entwurf',
				zusatz: (a.kundeId && namen.get(a.kundeId)) || '',
				geaendertAm: a.geaendertAm.getTime()
			});
	for (const k of db
		.select()
		.from(kunden)
		.where(eq(kunden.firmaId, firmaId))
		.orderBy(desc(kunden.geaendertAm))
		.limit(anzahl)
		.all())
		liste.push({
			art: 'kunde',
			href: `/kunden/${k.id}`,
			titel: kundenName(k),
			zusatz: `Nr. ${k.nummer}`,
			geaendertAm: k.geaendertAm.getTime()
		});
	for (const a of db
		.select()
		.from(ausgaben)
		.where(eq(ausgaben.firmaId, firmaId))
		.orderBy(desc(ausgaben.geaendertAm))
		.limit(anzahl)
		.all())
		liste.push({
			art: 'ausgabe',
			href: `/ausgaben/${a.id}`,
			titel: a.nummer,
			zusatz: a.empfaenger,
			geaendertAm: a.geaendertAm.getTime()
		});
	return liste.sort((a, b) => b.geaendertAm - a.geaendertAm).slice(0, anzahl);
}
