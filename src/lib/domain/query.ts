/**
 * Query-String mit geänderten Parametern (`null`/`undefined` entfernt einen Parameter), für Links und
 * `goto()` zusammen mit `resolve()` aus `$app/paths`:
 *
 *     resolve(`rechnungen${mitQuery(page.url.search, { status: 'offen' })}`)
 *
 * Ohne verbleibende Parameter kommt `?` zurück (gleiche Seite ohne Query). Der feste Typ `?…`
 * hält den Pfad für `resolve()` typprüfbar; eine Union mit `''` nimmt `resolve()` nicht an.
 */
export function mitQuery(
	aktuell: string | URLSearchParams,
	aenderungen: Record<string, string | null | undefined>
): `?${string}` {
	const p = new URLSearchParams(aktuell);
	for (const [name, wert] of Object.entries(aenderungen)) {
		if (wert === null || wert === undefined) p.delete(name);
		else p.set(name, wert);
	}
	const q = p.toString();
	return `?${q}`;
}
