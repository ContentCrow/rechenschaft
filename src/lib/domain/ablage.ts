// Hilfen für Ablagefelder (Dateien per Drag'n'Drop): Beim Ablegen prüft der Browser das
// accept-Attribut nicht – das übernimmt passtZu.

/** Passt die Datei zum accept-Attribut eines Datei-Felds („.pdf,image/*,application/zip“)? */
export function passtZu(datei: { name: string; type: string }, accept: string): boolean {
	const regeln = accept
		.split(',')
		.map((r) => r.trim().toLowerCase())
		.filter(Boolean);
	if (!regeln.length) return true;
	const name = datei.name.toLowerCase();
	const typ = datei.type.toLowerCase();
	return regeln.some((r) => {
		if (r.startsWith('.')) return name.endsWith(r);
		if (r.endsWith('/*')) return typ.startsWith(r.slice(0, -1));
		return typ === r;
	});
}

/** Teilt abgelegte Dateien in passende und abgelehnte (Namen) auf. */
export function sortiereAblage<T extends { name: string; type: string }>(
	dateien: T[],
	accept: string,
	mehrere: boolean
): { passend: T[]; abgelehnt: string[]; zuViele: boolean } {
	const passend = dateien.filter((d) => passtZu(d, accept));
	const abgelehnt = dateien.filter((d) => !passtZu(d, accept)).map((d) => d.name);
	const zuViele = !mehrere && passend.length > 1;
	return { passend: mehrere ? passend : passend.slice(0, 1), abgelehnt, zuViele };
}

/** Werden gerade Dateien gezogen (nicht Text oder Links)? */
export function ziehtDateien(e: DragEvent): boolean {
	return !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
}
