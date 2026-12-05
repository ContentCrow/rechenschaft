/** Lädt eine Datei in 8-MB-Teilen in eine Import-Sitzung (Server-Limit 20 MB je Anfrage). */
const TEIL = 8 * 1024 * 1024;

export async function ladeInTeilenHoch(
	datei: File,
	sitzung: string,
	fortschritt: (anteil: number) => void
): Promise<string | null> {
	for (let teil = 0, start = 0; start < datei.size || teil === 0; teil++, start += TEIL) {
		const antwort = await fetch(
			`/einstellungen/import/hochladen?sitzung=${sitzung}&name=${encodeURIComponent(datei.name)}&teil=${teil}`,
			{
				method: 'POST',
				headers: { 'content-type': 'application/octet-stream' },
				body: datei.slice(start, start + TEIL)
			}
		);
		if (!antwort.ok)
			return (await antwort.json().catch(() => ({ message: antwort.statusText }))).message;
		fortschritt(Math.min(1, (start + TEIL) / Math.max(1, datei.size)));
	}
	return null;
}
