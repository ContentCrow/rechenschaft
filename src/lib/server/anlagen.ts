import { and, desc, eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { anlagen } from './db/schema';
import {
	afaImJahr,
	METHODEN,
	restwertEnde,
	type AfaMethode,
	type AnlageWerte
} from '#lib/domain/afa.js';
import { sucheIn } from '#lib/domain/listen.js';
import { formatDatum } from '#lib/domain/datum.js';
import { istKleinunternehmerAm } from './rechnungen';
import { belegAnzahl, loescheAlleBelege, speichereBelege, type BelegEingang } from './belege';
import { protokolliere } from './aktivitaeten';

export function listeAnlagen(db: DB, firmaId: number) {
	const liste = db
		.select()
		.from(anlagen)
		.where(eq(anlagen.firmaId, firmaId))
		.orderBy(desc(anlagen.anschaffungsdatum), desc(anlagen.id))
		.all();
	const belege = belegAnzahl(
		db,
		firmaId,
		'anlage',
		liste.map((a) => a.id)
	);
	return liste.map((a) => ({ ...a, belege: belege.get(a.id) ?? 0 }));
}

export function holeAnlage(db: DB, firmaId: number, id: number) {
	return db
		.select()
		.from(anlagen)
		.where(and(eq(anlagen.firmaId, firmaId), eq(anlagen.id, id)))
		.get();
}

/**
 * Abschreibungsbasis nach Steuerstatus am Anschaffungstag: Kleinunternehmer können keine
 * Vorsteuer abziehen, die Umsatzsteuer gehört dann zu den Anschaffungskosten.
 */
export function abschreibungsbasis(db: DB, firmaId: number, w: AnlageWerte) {
	const ku = istKleinunternehmerAm(db, firmaId, w.anschaffungsdatum);
	return {
		vorsteuerAbziehbar: !ku,
		anschaffungskostenCent: ku ? w.betragBruttoCent : w.betragNettoCent
	};
}

export function speichereAnlage(
	db: DB,
	basis: string,
	firmaId: number,
	id: number | null,
	w: AnlageWerte,
	belege: BelegEingang[],
	nutzerId: number | null
) {
	const werte = { ...w, ...abschreibungsbasis(db, firmaId, w) };
	return db.transaction((tx) => {
		const gespeichert =
			id === null
				? tx
						.insert(anlagen)
						.values({ ...werte, firmaId })
						.returning()
						.get()
				: tx
						.update(anlagen)
						.set({ ...werte, geaendertAm: new Date() })
						.where(and(eq(anlagen.firmaId, firmaId), eq(anlagen.id, id)))
						.returning()
						.get();
		const b = speichereBelege(
			tx,
			basis,
			firmaId,
			'anlage',
			gespeichert.id,
			belege,
			`${gespeichert.anschaffungsdatum}_${gespeichert.bezeichnung}`
		);
		if (b.gespeichert.length)
			protokolliere(tx, {
				firmaId,
				bezugTyp: 'anlage',
				bezugId: gespeichert.id,
				text: `${b.gespeichert.length} Beleg(e) hinzugefügt: ${b.gespeichert.join(', ')}`,
				nutzerId
			});
		return { ...gespeichert, doppelteBelege: b.doppelt };
	});
}

export function loescheAnlage(db: DB, basis: string, firmaId: number, id: number) {
	db.transaction((tx) => {
		const entfernen = loescheAlleBelege(tx, basis, firmaId, 'anlage', id);
		tx.delete(anlagen)
			.where(and(eq(anlagen.firmaId, firmaId), eq(anlagen.id, id)))
			.run();
		return entfernen;
	})();
}

/** Liste wie in der Anlagenansicht: mit AfA und Restwert des Jahres, optional gefiltert. */
export function anlagenMitAfa(db: DB, firmaId: number, jahr: number, suche = '') {
	const liste = listeAnlagen(db, firmaId).map((a) => {
		const x = { ...a, methode: a.methode as AfaMethode };
		return { ...x, afaJahr: afaImJahr(x, jahr), restwert: restwertEnde(x, jahr) };
	});
	return sucheIn(liste, suche, (a) => [
		a.bezeichnung,
		a.bemerkung,
		METHODEN[a.methode].titel,
		formatDatum(a.anschaffungsdatum)
	]);
}
