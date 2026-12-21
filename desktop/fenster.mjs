// Fenster mit Geschäftsdaten (Hauptfenster, geöffnete Belege und PDFs) gemeinsam ausblenden und wieder
// zeigen: für die App-Sperre und für die Sicherung vor dem Beenden.
//
// Nicht über isVisible(): Unter macOS meldet Electron minimierte Fenster immer und sichtbare zeitweise
// als „nicht sichtbar“ (NativeWindowMac::IsVisible). Eine Auswahl danach ließe Fenster offen, die sich
// während der Sperre aus dem Dock holen lassen. Deshalb meldet main.mjs jedes Inhaltsfenster an.
//
// Ein einmaliges hide() reicht dort auch nicht: Läuft gerade die Animation beim Minimieren oder
// Wiederherstellen, holt macOS das Fenster danach zurück, und das Ereignis „show“ hängt davon ab, ob das
// Fenster verdeckt ist. Deshalb wird es wiederholt ausgeblendet, solange ein Grund besteht, und ist auf dem
// Mac so lange durchsichtig – auch ein kurz auftauchendes Fenster zeigt dann nichts.
//
// Ohne Electron-Import, damit es sich testen lässt (src/lib/server/fenster.spec.ts).

/**
 * @typedef {{ hide(): void, show(): void, minimize(): void, restore(): void, isMinimized(): boolean,
 *   isDestroyed(): boolean, setOpacity(wert: number): void,
 *   on(ereignis: any, fn: () => void): unknown }} Fenster
 */

const NACHFASSEN_MS = 200;

/** @param {{ durchsichtig?: boolean }} [wahl] durchsichtig: beim Verbergen zusätzlich (macOS) */
export function fensterVerwaltung({ durchsichtig = false } = {}) {
	/** @type {Set<Fenster>} */
	const fenster = new Set();
	/** Vor dem Ausblenden minimiert @type {Set<Fenster>} */
	const minimiert = new Set();
	/** Warum gerade nichts zu sehen sein darf, z. B. „sperre“ @type {Set<string>} */
	const gruende = new Set();

	/** @type {ReturnType<typeof setInterval> | undefined} */
	let uhr;

	const verberge = (/** @type {Fenster} */ f) => {
		if (f.isDestroyed()) return;
		if (durchsichtig) f.setOpacity(0);
		f.hide();
	};

	return {
		anzahl: () => fenster.size,

		/** Inhaltsfenster anmelden. Kommt es während einer Sperre dazu, bleibt es verborgen @param {Fenster} f */
		melde(f) {
			fenster.add(f);
			f.on('closed', () => {
				fenster.delete(f);
				minimiert.delete(f);
			});
			// Taucht es trotzdem auf (Dock, Taskleiste, zweiter Programmstart): sofort wieder weg
			for (const ereignis of ['show', 'restore'])
				f.on(ereignis, () => {
					if (gruende.size) verberge(f);
				});
			if (gruende.size) verberge(f);
		},

		/** Alle Inhaltsfenster ausblenden, bis derselbe Grund wieder aufgehoben ist @param {string} grund */
		verberge(grund) {
			const warOffen = !gruende.size;
			gruende.add(grund);
			for (const f of fenster) {
				if (warOffen && !f.isDestroyed() && f.isMinimized()) minimiert.add(f);
				verberge(f);
			}
			uhr ??= setInterval(() => fenster.forEach(verberge), NACHFASSEN_MS);
		},

		/**
		 * Grund aufheben. Gezeigt wird erst, wenn keiner mehr besteht. Minimierte Fenster bleiben
		 * minimiert, nur das Hauptfenster kommt immer nach vorn.
		 * @param {string} grund @param {Fenster | null} [haupt]
		 */
		zeige(grund, haupt = null) {
			gruende.delete(grund);
			if (gruende.size) return;
			clearInterval(uhr);
			uhr = undefined;
			for (const f of fenster) {
				if (f.isDestroyed()) continue;
				if (durchsichtig) f.setOpacity(1);
				if (minimiert.has(f) && f !== haupt) {
					f.minimize();
					continue;
				}
				if (minimiert.has(f)) f.restore();
				f.show();
			}
			minimiert.clear();
		}
	};
}
