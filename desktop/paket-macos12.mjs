/**
 * Paketbau für Macs, die bei macOS 12 stehen bleiben (ADR 0013): npm run paket:macos12
 *
 * Dieselbe App mit Electron 43 statt der Version aus package.json. Electron 44 und neuer verlangen
 * macOS 13. Nur Intel: Jeder Mac mit Apple-Chip bekommt ein neueres macOS.
 *
 * Ohne Blockmap und latest-mac.yml (writeUpdateInfo): Die Update-Datei nennt je Architektur genau ein
 * Paket, sonst käme das falsche an. Neue Versionen meldet die App trotzdem: release.mjs trägt den
 * Dateinamen unter `macos12` in latest-mac.yml ein, und `sonderpaket` sagt der App, dass sie ihn braucht.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const { build } = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8'));

export default {
	...build,
	// Letzte Reihe für macOS 12, nur innerhalb von 43.x anheben
	electronVersion: '43.10.1',
	// Steht nicht im Lockfile, deshalb hier festgelegt (SHASUMS256.txt des Electron-Releases, geprüft am
	// 21.12.2026). Beim Anheben der Version mit ändern.
	electronDownload: {
		checksums: {
			'electron-v43.10.1-darwin-x64.zip':
				'e858eedb493d9280a51c17bfb29c37416a22a702d61519adce85d3bd0ead6089'
		}
	},
	extraMetadata: { sonderpaket: 'macos12' },
	dmg: {
		...build.dmg,
		artifactName: 'Rechenschaft-${version}-macos12-${arch}.${ext}',
		writeUpdateInfo: false
	}
};
