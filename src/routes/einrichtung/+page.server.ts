import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { istEingerichtet, richteEin } from '#lib/server/einrichtung.js';
import { DATEN_VERZEICHNIS } from '#lib/server/datenVerzeichnis.js';
import { wiederherstellungsFehler } from '#lib/server/wiederherstellung.js';
import { istIsoDatum } from '#lib/domain/datum.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	if (istEingerichtet(db)) redirect(303, '/');
	return { wiederherstellungsFehler: wiederherstellungsFehler(DATEN_VERZEICHNIS)?.grund ?? null };
};

export const actions = {
	default: async ({ request }) => {
		if (istEingerichtet(db)) redirect(303, '/');
		const f = await request.formData();
		const werte = Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v).trim()]));
		const fehler: string[] = [];
		if (!werte.firmenname) fehler.push('Firmenname fehlt.');
		if (!werte.email?.includes('@')) fehler.push('E-Mail ist ungültig.');
		const reNr = Number(werte.naechsteRechnungsnummer);
		const kuNr = Number(werte.naechsteKundennummer);
		if (!Number.isInteger(reNr) || reNr < 1) fehler.push('Nächste Rechnungsnummer ist ungültig.');
		if (!Number.isInteger(kuNr) || kuNr < 1) fehler.push('Nächste Kundennummer ist ungültig.');
		if (!istIsoDatum(werte.kleinunternehmerSeit ?? ''))
			fehler.push('Datum „Kleinunternehmer seit“ ist ungültig.');
		if (fehler.length) return fail(400, { werte, fehler });

		await richteEin(db, {
			firmenname: werte.firmenname,
			inhaberVorname: werte.inhaberVorname ?? '',
			inhaberNachname: werte.inhaberNachname ?? '',
			email: werte.email,
			naechsteRechnungsnummer: reNr,
			naechsteKundennummer: kuNr,
			kleinunternehmerSeit: werte.kleinunternehmerSeit
		});
		// Startdialog: neu beginnen oder Daten übernehmen
		redirect(303, '/willkommen');
	}
} satisfies Actions;
