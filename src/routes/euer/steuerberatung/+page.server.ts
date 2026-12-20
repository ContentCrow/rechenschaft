import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { datevPruefblatt } from '#lib/server/datevExport.js';
import { euerJahre } from '#lib/server/euer.js';
import { holeRechnung } from '#lib/server/rechnungen.js';
import { archiviereRechnungsPdf } from '#lib/server/rechnungPdf.js';
import { fehlertext, protokolliere as protokolliereFehler } from '#lib/server/protokoll.js';
import type { Actions, PageServerLoad } from './$types';

function leseJahr(url: URL) {
	const jahr = Number(url.searchParams.get('jahr'));
	if (!Number.isInteger(jahr) || jahr < 2000 || jahr > 2100) error(400, 'Ungültiges Jahr');
	return jahr;
}

/** Prüfblatt vor der Übergabe an die Steuerberatung: was im Paket ist, was fehlt, was zu klären ist */
export const load: PageServerLoad = ({ locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const jahr = leseJahr(url);
	return {
		jahr,
		jahre: euerJahre(db, firmaId),
		...datevPruefblatt(db, DATEN_VERZEICHNIS, firmaId, jahr)
	};
};

export const actions = {
	/** PDFs abgeschlossener Rechnungen nachholen, die noch nie geöffnet wurden */
	pdfs: async ({ locals, url }) => {
		const { firmaId, id: nutzerId } = locals.nutzer!;
		const jahr = leseJahr(url);
		const offen = datevPruefblatt(db, DATEN_VERZEICHNIS, firmaId, jahr).fehlend.filter(
			(p) => p.erzeugbar
		);
		let erzeugt = 0;
		const fehler: string[] = [];
		for (const p of offen) {
			try {
				const r = holeRechnung(db, firmaId, p.id);
				if (!r?.nummer || r.pdfDateiId) continue;
				await archiviereRechnungsPdf(db, DATEN_VERZEICHNIS, r, firmaId, nutzerId, url);
				erzeugt++;
			} catch (e) {
				fehler.push(p.nr);
				protokolliereFehler(db, {
					quelle: 'server',
					pfad: `/rechnungen/${p.id}/pdf`,
					meldung: fehlertext(e)
				});
			}
		}
		return { erzeugt, fehler };
	}
} satisfies Actions;
