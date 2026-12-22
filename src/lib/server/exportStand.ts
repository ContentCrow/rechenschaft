/**
 * Vollexport zum Herunterladen. Er entsteht wie bei der Datensicherung aus einem Schnappschuss
 * (Datenbankkopie und Hardlinks auf die Dateien, beides verschlüsselt): Wer während eines großen
 * Downloads weiterarbeitet oder Belege löscht, bekommt trotzdem einen in sich stimmigen Export.
 */
import { randomUUID } from 'node:crypto';
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DB } from './db/oeffnen';
import { fehlertext, protokolliere } from './protokoll';
import { erstelleSchnappschuss, oeffneStand } from './schnappschuss';
import { vollExportStrom } from './vollexport';

const PRAEFIX = 'export-stand-';

/** Beim Start: Reste abgebrochener Downloads entfernen */
export function raeumeExportResteAuf(basis: string) {
	for (const d of readdirSync(basis))
		if (d.startsWith(PRAEFIX)) rmSync(join(basis, d), { recursive: true, force: true });
}

export function exportDownload(db: DB, basis: string, firmaId: number): ReadableStream<Uint8Array> {
	const ordner = join(basis, PRAEFIX + randomUUID());
	const schluessel = (globalThis as { __rechenschaftDbSchluessel?: string })
		.__rechenschaftDbSchluessel;
	let kopie: ReturnType<typeof oeffneStand> | undefined;
	const aufraeumen = () => {
		kopie?.schliesse();
		kopie = undefined;
		rmSync(ordner, { recursive: true, force: true });
	};
	try {
		erstelleSchnappschuss(db, basis, firmaId, schluessel, ordner);
		kopie = oeffneStand(db, ordner, schluessel);
	} catch (e) {
		// Kein Schnappschuss (Platte voll, Datenbank beschädigt): Der Export muss trotzdem herauskommen
		aufraeumen();
		protokolliere(db, {
			quelle: 'server',
			pfad: 'Vollexport',
			status: 0,
			meldung: `Export ohne Schnappschuss: ${fehlertext(e)}`
		});
	}
	const { teile } = kopie
		? vollExportStrom(kopie.db, ordner, firmaId)
		: vollExportStrom(db, basis, firmaId);
	return new ReadableStream<Uint8Array>({
		pull(ctrl) {
			try {
				const t = teile.next();
				if (!t.done) return ctrl.enqueue(new Uint8Array(t.value));
				aufraeumen();
				ctrl.close();
			} catch (e) {
				aufraeumen();
				ctrl.error(e);
			}
		},
		cancel: aufraeumen
	});
}
