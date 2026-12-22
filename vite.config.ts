import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/**
 * Hash des Thema-Skripts in src/app.html für die CSP. Seiten ohne Client-JavaScript (Druckansichten,
 * csr = false) bekommen von SvelteKit keinen Nonce – dort erlaubt der Hash genau dieses Skript.
 * Wird bei jedem Build aus der Datei berechnet, bleibt also bei Änderungen am Skript gültig.
 */
function themaSkriptHash() {
	// SvelteKit liefert die Vorlage mit LF aus (unter Windows liegt sie oft mit CRLF vor)
	const html = readFileSync('src/app.html', 'utf8').replaceAll('\r\n', '\n');
	const skript = /<script[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
	if (skript === undefined) throw new Error('Thema-Skript in src/app.html nicht gefunden');
	return `sha256-${createHash('sha256').update(skript).digest('base64')}` as const;
}

/**
 * Dev-Server: die tatsächliche Adresse (Port kann bei Belegung abweichen) für die PDF-Erzeugung
 * merken. Chromium ruft die Druckansicht dann direkt auf statt über die Adresse der Anfrage –
 * hinter `tailscale serve` wäre das z. B. http://<rechner>.ts.net:80, wo niemand lauscht.
 */
const devAdresse: Plugin = {
	name: 'rechenschaft-dev-adresse',
	apply: 'serve',
	configureServer(server) {
		server.httpServer?.once('listening', () => {
			const a = server.httpServer?.address();
			if (!a || typeof a === 'string') return;
			const host =
				a.address === '::' || a.address === '0.0.0.0'
					? 'localhost'
					: a.address.includes(':')
						? `[${a.address}]`
						: a.address;
			process.env.RECHENSCHAFT_DEV_URL = `${server.config.server.https ? 'https' : 'http'}://${host}:${a.port}`;
		});
	}
};

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), '');
	/**
	 * Dev-Server (npm run dev): Hostnamen, unter denen er erreichbar sein darf – Schutz gegen
	 * DNS-Rebinding. localhost und IP-Adressen erlaubt Vite immer; Tailscale-Namen (*.ts.net)
	 * sind hier freigegeben, weitere (z. B. den Rechnernamen) in .env: DEV_HOSTS=meinpc,nas
	 */
	const erlaubteHosts = [
		'.ts.net',
		...(env.DEV_HOSTS ?? '')
			.split(',')
			.map((h) => h.trim())
			.filter(Boolean)
	];
	return {
		// Versteckte Sourcemaps (ohne Verweis im Code): desktop/lizenzhinweise.mjs liest daraus, welche
		// Pakete eingebündelt sind, und entfernt die Client-Karten vor dem Paketbau wieder.
		build: { sourcemap: 'hidden' },
		server: { allowedHosts: erlaubteHosts },
		preview: { allowedHosts: erlaubteHosts },
		plugins: [
			devAdresse,
			tailwindcss(),
			sveltekit({
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				adapter: adapter(),
				/**
				 * Strikte CSP für alle Seiten (Bedrohungsmodell T2): Skripte nur aus der App (SvelteKit setzt
				 * Nonces, das Thema-Skript in app.html trägt %sveltekit.nonce%), keine fremden Quellen.
				 * Belege und PDFs erscheinen in eigenen iframes; Bildvorschau beim Hochladen über blob:.
				 * Inline-Styles braucht Svelte (style-Attribute, Übergänge).
				 */
				csp: {
					mode: 'auto',
					directives: {
						'default-src': ['self'],
						'script-src': ['self', themaSkriptHash()],
						'style-src': ['self', 'unsafe-inline'],
						'img-src': ['self', 'data:', 'blob:'],
						'font-src': ['self', 'data:'],
						'connect-src': ['self'],
						'frame-src': ['self'],
						'worker-src': ['self'],
						'manifest-src': ['self'],
						'object-src': ['none'],
						'base-uri': ['self'],
						'form-action': ['self'],
						'frame-ancestors': ['self']
					}
				}
			})
		],
		test: {
			expect: { requireAssertions: true },
			projects: [
				{
					extends: './vite.config.ts',
					test: {
						name: 'server',
						environment: 'node',
						// Demo-Daten mit PDFs und restic brauchen unter Last länger als die üblichen 5 s
						testTimeout: 30_000,
						hookTimeout: 60_000,
						include: ['src/**/*.{test,spec}.{js,ts}'],
						exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
					}
				}
			]
		}
	};
});
