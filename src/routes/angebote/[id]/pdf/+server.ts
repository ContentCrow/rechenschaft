import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { holeAngebot } from '#lib/server/angebote.js';
import {
	erzeugeDruckToken,
	interneUrl,
	renderePdf,
	seitenAnzahl,
	setzeMetadaten,
	ueberlagere,
	verwerfeDruckToken
} from '#lib/server/pdf.js';
import { inhaltsDisposition } from '#lib/server/dateiname.js';
import { ladeAngebotDokument } from '#lib/server/dokument.js';
import type { RequestHandler } from './$types';

/**
 * PDF eines Angebots – wird jedes Mal erzeugt (Angebote sind keine Buchungsbelege; nach dem
 * Abschließen ist der Inhalt ohnehin eingefroren). Entwürfe tragen ein Wasserzeichen.
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const firmaId = locals.nutzer!.firmaId;
	const a = holeAngebot(db, firmaId, Number(params.id));
	if (!a) error(404, 'Angebot nicht gefunden');
	const token = erzeugeDruckToken(a.id, firmaId, 'angebot');
	const basis = `${interneUrl(url)}/druck/angebot/${a.id}?t=${token}`;
	let pdf: Buffer;
	try {
		pdf = await renderePdf(basis);
		const seiten = await seitenAnzahl(pdf);
		if (seiten > 1)
			pdf = await ueberlagere(
				pdf,
				await renderePdf(`${basis}&ueberlagerung=${seiten}`, { hintergrund: false })
			);
		const dok = ladeAngebotDokument(db, a);
		pdf = await setzeMetadaten(pdf, {
			titel: `Angebot ${a.nummer ?? '(Entwurf)'}`,
			autor: dok.fusszeile[0]?.split('\n')[0] ?? '',
			betreff: dok.empfaenger[0]
		});
	} finally {
		verwerfeDruckToken(token);
	}
	const name = a.nummer ? `Angebot-${a.nummer}.pdf` : 'Entwurf-Angebot.pdf';
	return new Response(new Uint8Array(pdf), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': inhaltsDisposition(name, url.searchParams.get('anzeigen') === '1'),
			'Cache-Control': 'private, no-store'
		}
	});
};
