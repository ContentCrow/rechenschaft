/**
 * Zeitangaben für die Zeiterfassung. Eingaben wie in der Excel-Tabelle („2:15“) oder als
 * Dezimalstunden („2,25“, „1.5“), mit Einheiten („2h 15m“, „90 min“). Gespeichert wird in Minuten.
 */

/** Minuten aus einer Eingabe; wirft bei unlesbarer Angabe. Leere Eingabe = null. */
export function parseDauer(eingabe: string): number | null {
	const s = eingabe.trim().toLowerCase().replace(/\s+/g, ' ');
	if (!s) return null;
	let m: RegExpExecArray | null;
	if ((m = /^(\d{1,4}):([0-5]?\d)(?::[0-5]\d)?$/.exec(s))) return Number(m[1]) * 60 + Number(m[2]);
	if (
		(m =
			/^(?:(\d+(?:[.,]\d+)?)\s*(?:h|std\.?|stunden?))?\s*(?:(\d+)\s*(?:m|min\.?|minuten?))?$/.exec(
				s
			)) &&
		(m[1] || m[2])
	)
		return Math.round(Number((m[1] ?? '0').replace(',', '.')) * 60) + Number(m[2] ?? 0);
	if ((m = /^(\d+(?:[.,]\d+)?)$/.exec(s))) return Math.round(Number(m[1].replace(',', '.')) * 60);
	throw new Error(`„${eingabe}“ ist keine gültige Zeit (z. B. 1:30 oder 1,5).`);
}

/** „2:15“; negative Werte mit Minus (z. B. überzogenes Kontingent). */
export function formatDauer(minuten: number | null | undefined): string {
	if (minuten === null || minuten === undefined) return '';
	const v = minuten < 0 ? '−' : '';
	const a = Math.abs(Math.round(minuten));
	return `${v}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
}

/** Abgerechnete Zeit, sonst erfasste Zeit. */
export const zaehlendeMinuten = (z: { minuten: number; abgerechnetMinuten: number | null }) =>
	z.abgerechnetMinuten ?? z.minuten;
