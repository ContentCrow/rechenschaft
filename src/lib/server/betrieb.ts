import { asc, desc, eq, sql } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { firmen, nutzer } from './db/schema';

/**
 * Desktop-Betrieb ohne Anmeldung: Es gibt genau eine Person. Sie ist der (erste) Nutzer der
 * eingerichteten Firma – ohne Sitzung, ohne Cookie. Den Rechner schützt das Benutzerkonto des
 * Betriebssystems, die Daten zusätzlich wahlweise das Anwendungspasswort (ADR 0006).
 */
export function desktopNutzer(db: DB) {
	const n = db
		.select({
			id: nutzer.id,
			name: nutzer.name,
			email: nutzer.email,
			firmaId: nutzer.firmaId,
			rolle: nutzer.rolle,
			verwaltung: firmen.verwaltung
		})
		.from(nutzer)
		.innerJoin(firmen, eq(nutzer.firmaId, firmen.id))
		.where(eq(firmen.verwaltung, false))
		// Nach einer Übernahme gibt es nur eine Firma. Liegen (aus einem Server-Datenordner) mehrere
		// vor, gilt die mit den meisten Rechnungen – dort stehen die Geschäftsdaten.
		.orderBy(
			desc(sql`(SELECT count(*) FROM rechnungen r WHERE r.firma_id = ${firmen.id})`),
			asc(nutzer.id)
		)
		.get();
	return n ?? null;
}
