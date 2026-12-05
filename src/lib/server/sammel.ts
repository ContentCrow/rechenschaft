/** Sammelaktionen aus Listen: jede ID einzeln ausführen, Fehler je Eintrag sammeln. */
export interface SammelErgebnis {
	aktion: string;
	erledigt: number;
	fehler: { name: string; grund: string }[];
}

export function idsAus(f: FormData): number[] {
	return [...new Set(f.getAll('id').map(Number))].filter((n) => Number.isInteger(n) && n > 0);
}

export function fuerAlle(
	aktion: string,
	ids: number[],
	name: (id: number) => string | null,
	ausfuehren: (id: number) => void
): SammelErgebnis {
	const e: SammelErgebnis = { aktion, erledigt: 0, fehler: [] };
	for (const id of ids) {
		const n = name(id);
		if (n === null) continue; // gehört nicht zur Firma oder existiert nicht
		try {
			ausfuehren(id);
			e.erledigt++;
		} catch (err) {
			e.fehler.push({ name: n, grund: (err as Error).message });
		}
	}
	return e;
}
