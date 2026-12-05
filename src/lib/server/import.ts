import readXlsxFile from 'read-excel-file/node';
import { pruefeOfficeDatei } from './zipLesen';
import { and, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { kunden } from './db/schema';
import { zieheZaehlerNach } from './nummern';
import { validiereKunde, type KundenWerte } from '#lib/domain/kunde.js';
import type { Zelle } from '#lib/domain/import/invoizKunden.js';

/** Liest das erste Tabellenblatt einer .xlsx-Datei als Zeilen. */
export async function leseExcel(daten: Buffer): Promise<Zelle[][]> {
	pruefeOfficeDatei(daten); // vor der Bibliothek: Schutz gegen ZIP-Bomben
	const blaetter = (await readXlsxFile(daten)) as unknown as { sheet: string; data: Zelle[][] }[];
	return blaetter[0]?.data ?? [];
}

/** Liest alle Tabellenblätter einer .xlsx-Datei. */
export async function leseExcelBlaetter(
	daten: Buffer
): Promise<{ name: string; zeilen: Zelle[][] }[]> {
	pruefeOfficeDatei(daten);
	const blaetter = (await readXlsxFile(daten)) as unknown as { sheet: string; data: Zelle[][] }[];
	return blaetter.map((b) => ({ name: b.sheet, zeilen: b.data }));
}

export function vorhandeneKundennummern(db: DB, firmaId: number) {
	return new Set(
		db
			.select({ n: kunden.nummer })
			.from(kunden)
			.where(eq(kunden.firmaId, firmaId))
			.all()
			.map((k) => k.n)
	);
}

/** Legt Kunden an; vorhandene Nummern werden übersprungen. Alles oder nichts (Transaktion). */
export function importiereKunden(db: DB, firmaId: number, liste: KundenWerte[]) {
	return db.transaction((tx) => {
		let angelegt = 0;
		let uebersprungen = 0;
		for (const roh of liste) {
			const r = validiereKunde(roh as unknown as Record<string, string>);
			if (!r.ok) throw new Error(`Kunde ${roh.nummer}: ${Object.values(r.fehler).join(' ')}`);
			const w = {
				...r.werte,
				rabattHundertstel: 0,
				anmerkungAnzeigen: false,
				zahlungsbedingungId: null
			};
			const vorhanden = tx
				.select({ id: kunden.id })
				.from(kunden)
				.where(and(eq(kunden.firmaId, firmaId), eq(kunden.nummer, w.nummer)))
				.get();
			if (vorhanden) {
				uebersprungen++;
				continue;
			}
			tx.insert(kunden)
				.values({ ...w, firmaId })
				.run();
			zieheZaehlerNach(tx, firmaId, 'kunde', w.nummer);
			angelegt++;
		}
		return { angelegt, uebersprungen };
	});
}
