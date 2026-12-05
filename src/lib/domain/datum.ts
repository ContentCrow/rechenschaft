/** Kalenderdaten als ISO-Text "YYYY-MM-DD" – ohne Zeitzonenprobleme. */

export function heuteIso(jetzt = new Date()): string {
	const y = jetzt.getFullYear();
	const m = String(jetzt.getMonth() + 1).padStart(2, '0');
	const d = String(jetzt.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

export function istIsoDatum(s: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
	const [y, m, d] = s.split('-').map(Number);
	const dt = new Date(Date.UTC(y, m - 1, d));
	return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addiereTage(iso: string, tage: number): string {
	const [y, m, d] = iso.split('-').map(Number);
	const dt = new Date(Date.UTC(y, m - 1, d + tage));
	return dt.toISOString().slice(0, 10);
}

/** "2026-11-01" -> "01.11.2026" */
export function formatDatum(iso: string | null | undefined): string {
	if (!iso) return '';
	const [y, m, d] = iso.split('-');
	return `${d}.${m}.${y}`;
}

/** "01.11.2026" oder "1.11.2026" -> "2026-11-01"; ISO wird durchgereicht. */
export function parseDatum(eingabe: string): string {
	const s = eingabe.trim();
	if (istIsoDatum(s)) return s;
	const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
	if (!m) throw new Error(`Kein gültiges Datum: "${eingabe}"`);
	const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
	if (!istIsoDatum(iso)) throw new Error(`Kein gültiges Datum: "${eingabe}"`);
	return iso;
}

export function jahrVon(iso: string): number {
	return Number(iso.slice(0, 4));
}
