/**
 * Geräteseitige Einstellung für Benachrichtigungen: Ton (im localStorage).
 */
const TON_SCHLUESSEL = 'rechenschaft:ton';

export function tonAn(): boolean {
	try {
		return localStorage.getItem(TON_SCHLUESSEL) === 'an';
	} catch {
		return false;
	}
}

export function setzeTon(an: boolean) {
	try {
		localStorage.setItem(TON_SCHLUESSEL, an ? 'an' : 'aus');
	} catch {
		/* privates Fenster o. Ä. – dann eben ohne Ton */
	}
}

/** Kurzer, dezenter Zweiklang (ohne Audiodatei). Browser erlauben Ton erst nach einer Bedienung. */
export function spieleTon() {
	try {
		const ctx = new AudioContext();
		const jetzt = ctx.currentTime;
		for (const [frequenz, start] of [
			[880, 0],
			[1320, 0.14]
		]) {
			const osz = ctx.createOscillator();
			const laut = ctx.createGain();
			osz.type = 'sine';
			osz.frequency.value = frequenz;
			laut.gain.setValueAtTime(0.0001, jetzt + start);
			laut.gain.exponentialRampToValueAtTime(0.15, jetzt + start + 0.02);
			laut.gain.exponentialRampToValueAtTime(0.0001, jetzt + start + 0.25);
			osz.connect(laut).connect(ctx.destination);
			osz.start(jetzt + start);
			osz.stop(jetzt + start + 0.3);
		}
		setTimeout(() => ctx.close(), 800);
	} catch {
		/* kein Audio verfügbar */
	}
}
