/** Filter der Rechnungsliste – gemeinsam für Liste (Browser) und Blättern (Server). */
export interface FilterbareRechnung {
	nummer: string | null;
	kundeName: string;
	status: string;
	typ: string;
	ueberfaellig: boolean;
}

export const passtFilter = (r: FilterbareRechnung, f: string) =>
	f === 'alle' ||
	(f === 'ueberfaellig'
		? r.ueberfaellig
		: f === 'storniert'
			? r.status === 'storniert' || r.typ === 'storno'
			: r.status === f && r.typ === 'rechnung');

export function filtereRechnungen<T extends FilterbareRechnung>(
	liste: T[],
	f: string,
	suche: string
) {
	const q = suche.trim().toLowerCase();
	return liste.filter(
		(r) => passtFilter(r, f) && (!q || `${r.nummer ?? ''} ${r.kundeName}`.toLowerCase().includes(q))
	);
}
