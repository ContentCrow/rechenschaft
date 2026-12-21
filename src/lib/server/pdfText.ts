import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * Optionen für fremde PDFs (Belege, Importe): kein eval aus dem PDF heraus (Schutz vor
 * Schriftart-Exploits wie CVE-2024-4367), keine Schriften ins System, keine Systemschriften.
 */
export const PDFJS_SICHER = {
	isEvalSupported: false,
	disableFontFace: true,
	useSystemFonts: false,
	verbosity: 0
} as const;

interface Textstueck {
	text: string;
	von: number;
	bis: number;
	/** Schriftgröße, Maßstab für die Lücke zum vorigen Stück */
	groesse: number;
	/** im PDF steht davor ein Leerzeichen */
	leerDavor: boolean;
}

/**
 * Setzt die Stücke einer Zeile zusammen. Unterschnittene Schriften (z. B. unter macOS) liefert
 * pdf.js in Wortstücken: Was ohne Leerzeichen und ohne Lücke aneinanderstößt, ist ein Wort.
 */
function verbinde(teile: Textstueck[]): string {
	teile.sort((a, b) => a.von - b.von);
	let zeile = '';
	teile.forEach((t, i) => {
		const luecke = i ? Math.abs(t.von - teile[i - 1].bis) : 0;
		if (i && (t.leerDavor || luecke > 0.15 * t.groesse)) zeile += ' ';
		zeile += t.text;
	});
	return zeile;
}

/** Extrahiert Textzeilen (von oben nach unten, links nach rechts) aus allen Seiten eines PDFs. */
export async function pdfZeilen(daten: Buffer): Promise<string[]> {
	const doc = await getDocument({
		data: new Uint8Array(daten),
		...PDFJS_SICHER
	}).promise;
	const ergebnis: string[] = [];
	try {
		for (let s = 1; s <= doc.numPages; s++) {
			const inhalt = await (await doc.getPage(s)).getTextContent();
			const zeilen: { y: number; teile: Textstueck[] }[] = [];
			let leerDavor = false;
			for (const it of inhalt.items) {
				if (!('str' in it)) continue;
				const text = it.str.trim();
				if (!text) {
					leerDavor ||= it.str !== '';
					continue;
				}
				const [x, y] = [it.transform[4], it.transform[5]];
				let z = zeilen.find((l) => Math.abs(l.y - y) <= 2);
				if (!z) zeilen.push((z = { y, teile: [] }));
				z.teile.push({
					text,
					von: x,
					bis: x + it.width,
					groesse: Math.hypot(it.transform[2], it.transform[3]),
					leerDavor: leerDavor || /^\s/.test(it.str)
				});
				leerDavor = /\s$/.test(it.str);
			}
			zeilen.sort((a, b) => b.y - a.y);
			for (const z of zeilen) ergebnis.push(verbinde(z.teile));
		}
	} finally {
		await doc.destroy();
	}
	return ergebnis;
}
