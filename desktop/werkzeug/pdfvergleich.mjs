import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe');
const require = createRequire(join(WURZEL, 'package.json'));
const pdfjs = await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);

async function lies(datei) {
	const doc = await pdfjs.getDocument({
		data: new Uint8Array(readFileSync(datei)),
		isEvalSupported: false
	}).promise;
	const seiten = [];
	for (let i = 1; i <= doc.numPages; i++) {
		const s = await doc.getPage(i);
		const vp = s.getViewport({ scale: 1 });
		const text = await s.getTextContent();
		seiten.push({
			breite: vp.width,
			hoehe: vp.height,
			items: text.items
				.filter((t) => t.str.trim())
				.map((t) => ({
					s: t.str,
					x: t.transform[4],
					y: t.transform[5],
					h: t.height,
					f: text.styles[t.fontName]?.fontFamily
				}))
		});
	}
	return seiten;
}

for (const id of [1, 14, 9, 15]) {
	const a = await lies(join(AUSGABE, 'pdf', `a-${id}.pdf`));
	const b = await lies(join(AUSGABE, 'pdf', `b-${id}.pdf`));
	let maxAbw = 0;
	let textGleich = true;
	let schriftGleich = true;
	for (let p = 0; p < Math.min(a.length, b.length); p++) {
		const ia = a[p].items;
		const ib = b[p].items;
		if (ia.length !== ib.length) textGleich = false;
		for (let k = 0; k < Math.min(ia.length, ib.length); k++) {
			if (ia[k].s !== ib[k].s) textGleich = false;
			if (ia[k].f !== ib[k].f) schriftGleich = false;
			maxAbw = Math.max(maxAbw, Math.abs(ia[k].x - ib[k].x), Math.abs(ia[k].y - ib[k].y));
		}
	}
	console.log(
		`Rechnung ${id}: Seiten ${a.length}/${b.length}, Maße ${a[0].breite.toFixed(1)}×${a[0].hoehe.toFixed(1)} / ${b[0].breite.toFixed(1)}×${b[0].hoehe.toFixed(1)} pt, ` +
			`Textstellen ${a.reduce((n, s) => n + s.items.length, 0)}/${b.reduce((n, s) => n + s.items.length, 0)}, Text gleich: ${textGleich}, Schriften gleich: ${schriftGleich}, größte Positionsabweichung: ${maxAbw.toFixed(3)} pt`
	);
}
