// Änderungsliste (CHANGELOG.md) für die App: wird beim Bauen eingebettet, damit sie auch im
// Docker-Image vorliegt. Einfaches Markdown: Listenpunkte (auch mehrzeilig), **fett**, `Code`.
import roh from '../../../CHANGELOG.md?raw';

export interface Version {
	/** „v0.3.1“ – oder „Unveröffentlicht“ */
	version: string;
	datum: string;
	/** Listenpunkte als sicheres HTML (nur <strong> und <code>) */
	punkte: string[];
}

const esc = (s: string) =>
	s.replace(
		/[&<>"']/g,
		(z) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z]!
	);

export function inline(text: string): string {
	return esc(text)
		.replace(/`([^`]+)`/g, '<code>$1</code>')
		.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

export function leseAenderungen(markdown: string = roh): Version[] {
	const versionen: Version[] = [];
	let aktuell: Version | null = null;
	let punkt: string | null = null;
	const punktAbschliessen = () => {
		if (aktuell && punkt !== null) aktuell.punkte.push(inline(punkt.trim()));
		punkt = null;
	};
	for (const zeile of markdown.split('\n')) {
		const kopf = /^##\s+(.+?)(?:\s+[–-]\s+(.+))?\s*$/.exec(zeile);
		if (kopf) {
			punktAbschliessen();
			aktuell = { version: kopf[1].trim(), datum: (kopf[2] ?? '').trim(), punkte: [] };
			versionen.push(aktuell);
		} else if (aktuell && /^\s*-\s+/.test(zeile)) {
			punktAbschliessen();
			punkt = zeile.replace(/^\s*-\s+/, '');
		} else if (aktuell && punkt !== null && zeile.trim()) {
			punkt += ' ' + zeile.trim();
		} else if (!zeile.trim()) {
			punktAbschliessen();
		}
	}
	punktAbschliessen();
	return versionen;
}

/** Für die Anzeige: veröffentlichte Versionen; „Unveröffentlicht“ nur in der Entwicklung. */
export function aenderungenFuer(appVersion: string): Version[] {
	return leseAenderungen().filter(
		(v) => v.version !== 'Unveröffentlicht' || appVersion === 'entwicklung'
	);
}
