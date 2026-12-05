import { db } from '#lib/server/db/index.js';
import { anzahlUngelesen, liste, pruefeGedrosselt } from '#lib/server/benachrichtigungen.js';
import { firmen } from '#lib/server/db/schema.js';
import { aktiveModule } from '#lib/domain/module.js';
import { APP_VERSION } from '#lib/server/version.js';
import { ausgeblendeteSpalten } from '#lib/domain/tabellen.js';
import { eq } from 'drizzle-orm';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, cookies, depends }) => {
	depends('app:benachrichtigungen');
	const nutzer = locals.nutzer;
	if (nutzer) pruefeGedrosselt(db, nutzer.firmaId);
	const ansicht = nutzer
		? db
				.select({ m: firmen.deaktivierteModule, s: firmen.tabellenSpalten })
				.from(firmen)
				.where(eq(firmen.id, nutzer.firmaId))
				.get()
		: undefined;
	return {
		nutzer,
		version: APP_VERSION,
		/** Desktop-Menü eingeklappt (nur Symbole) – per Cookie, damit beim Laden nichts springt. */
		menueSchmal: cookies.get('menue') === 'schmal',
		/** Ein-/ausgeblendete Funktionen (Einstellungen → Funktionen). */
		module: aktiveModule(ansicht?.m ?? []),
		/** In den Einstellungen ausgeblendete Tabellenspalten. */
		ausgeblendeteSpalten: ausgeblendeteSpalten(ansicht?.s),
		benachrichtigungen: nutzer
			? {
					ungelesen: anzahlUngelesen(db, nutzer.firmaId),
					liste: liste(db, nutzer.firmaId, 30)
				}
			: null
	};
};
