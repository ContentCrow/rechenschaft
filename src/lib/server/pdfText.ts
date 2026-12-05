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
			const zeilen: { y: number; teile: [number, string][] }[] = [];
			for (const it of inhalt.items) {
				if (!('str' in it) || !it.str.trim()) continue;
				const [x, y] = [it.transform[4], it.transform[5]];
				let z = zeilen.find((l) => Math.abs(l.y - y) <= 2);
				if (!z) zeilen.push((z = { y, teile: [] }));
				z.teile.push([x, it.str]);
			}
			zeilen.sort((a, b) => b.y - a.y);
			for (const z of zeilen)
				ergebnis.push(
					z.teile
						.sort((a, b) => a[0] - b[0])
						.map((t) => t[1].trim())
						.join(' ')
				);
		}
	} finally {
		await doc.destroy();
	}
	return ergebnis;
}
