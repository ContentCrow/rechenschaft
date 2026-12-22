/** Dateinamen: plattformtauglich machen und nichtssagende Namen erkennen. */

/** Dateiname für Windows, macOS und Linux gültig machen. */
export function sichererName(s: string, max = 90) {
	const t = s
		// eslint-disable-next-line no-control-regex -- Steuerzeichen gehören nicht in Dateinamen
		.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
		.replace(/\s+/g, ' ')
		.replace(/^[.\s]+|[.\s]+$/g, '')
		.slice(0, max)
		.trim();
	return t || 'Beleg';
}

/**
 * Content-Disposition mit beliebigem Dateinamen. Header kennen nur Latin-1: Zeichen wie „–“ (etwa aus
 * dem Nummernkreis) ließen die Antwort scheitern. Der volle Name steht deshalb kodiert in `filename*`.
 */
export function inhaltsDisposition(name: string, anzeigen = false) {
	const n = name
		// eslint-disable-next-line no-control-regex -- Steuerzeichen gehören nicht in Dateinamen
		.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
		.replace(/[\ud800-\udfff]/gu, '_'); // halbe Zeichenpaare kann encodeURIComponent nicht kodieren
	const einfach = n.replace(/[^\x20-\x7e]/g, '_');
	const kodiert = encodeURIComponent(n).replace(
		/['()*]/g,
		(z) => `%${z.charCodeAt(0).toString(16).toUpperCase()}`
	);
	return `${anzeigen ? 'inline' : 'attachment'}; filename="${einfach}"; filename*=UTF-8''${kodiert}`;
}

export const endung = (name: string, mime: string) =>
	/\.[a-z0-9]{2,4}$/i.exec(name)?.[0].toLowerCase() ??
	({
		'application/pdf': '.pdf',
		'image/jpeg': '.jpg',
		'image/png': '.png',
		'application/xml': '.xml'
	}[mime] ||
		'');

/**
 * Nichtssagende Namen, wie sie Kameras, Smartphones oder Scanner vergeben
 * („image.jpg“, „IMG_20261101_143200.jpg“, „PXL_…“, „foto-1730…“, „scan0001.pdf“, UUIDs).
 */
export function istGenerischerName(name: string): boolean {
	const stamm = name.replace(/\.[^.]+$/, '').trim();
	if (/^[0-9a-f-]{20,}$/i.test(stamm)) return true;
	return /^(image|img|photo|foto|pxl|dsc|dscn|dcim|bild|scan|screenshot|whatsapp image|signal|document|dokument|file|datei|camera|kamera|capture|beleg)?[\s_-]*[\d\s_\-.:()]*$/i.test(
		stamm
	);
}
