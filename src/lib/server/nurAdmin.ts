import { error } from '@sveltejs/kit';

/** Für Formular-Aktionen im Admin-Bereich: Layout-Load schützt Aktionen nicht. */
export function nurAdmin(locals: App.Locals) {
	if (locals.nutzer?.rolle !== 'admin') error(403, 'Nur für Admins.');
	return locals.nutzer;
}
