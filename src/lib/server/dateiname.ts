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
