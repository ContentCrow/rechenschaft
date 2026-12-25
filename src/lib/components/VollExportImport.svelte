<script lang="ts">
	import { resolve } from '$app/paths';
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import type { VollImportAnalyse } from '#lib/server/vollexport.js';
	import { ladeInTeilenHoch } from '#lib/hochladen.js';

	let {
		vorschau,
		ergebnis,
		fehler,
		nurImport = false,
		exportPrimaer = false
	}: {
		vorschau: (VollImportAnalyse & { sitzung: string }) | null;
		ergebnis: Record<string, number> | null;
		fehler: string | null;
		/** Im Startdialog: nur Einspielen, ohne Export-Abschnitt. */
		nurImport?: boolean;
		/** Nur solange auf der Seite kein Import zur Bestätigung vorliegt. */
		exportPrimaer?: boolean;
	} = $props();

	let datei = $state<FileList | null>(null);
	let sitzung = $state('');
	let fortschritt = $state(0);
	let laeuft = $state(false);
	let uploadFehler = $state('');
	let vorschauFormular: HTMLFormElement | undefined = $state();

	async function hochladen() {
		const d = datei?.[0];
		if (!d) return;
		laeuft = true;
		uploadFehler = '';
		sitzung = crypto.randomUUID();
		fortschritt = 0;
		const f = await ladeInTeilenHoch(d, sitzung, (x) => (fortschritt = x));
		if (f) {
			uploadFehler = f;
			laeuft = false;
			return;
		}
		vorschauFormular?.requestSubmit();
	}
	const fertig =
		() =>
		async ({ update }: { update: () => Promise<void> }) => {
			await update();
			laeuft = false;
		};
	const summe = (r: Record<string, number>) => Object.values(r).reduce((s, n) => s + n, 0);
</script>

{#if !nurImport}
	<section class="blatt p-4 md:p-6">
		<h2 class="ueberschrift-abschnitt">Rechenschaft-Export</h2>
		<p class="mt-1 text-sm text-leise">
			Alle Daten, Einstellungen und Dateien als ZIP: eine CSV-Datei je Tabelle (Excel-tauglich) und
			alle Belege und Rechnungen mit sprechenden Namen, z. B.
			<code>belege/ausgaben/2025/001_Netcup_Webhosting.pdf</code>. Zum Umziehen auf einen anderen
			Rechner oder als zusätzliche Sicherung. Benutzerkonto und Passwort sind nicht enthalten.
		</p>
		<p class="mt-2 text-sm text-klaeren">
			Das ZIP ist nicht verschlüsselt. Wer die Datei hat, kann alle Kunden, Rechnungen und Belege
			lesen. Lege sie nur dort ab, wo sie geschützt ist, und lösche Kopien im Download-Ordner.
		</p>
		<a
			href={resolve('/einstellungen/export')}
			download
			class="mt-4 {exportPrimaer ? 'knopf-primaer' : 'knopf-sekundaer'}">Export herunterladen</a
		>
	</section>
{/if}

<section class={nurImport ? '' : 'blatt p-4 md:p-6'}>
	{#if !nurImport}<h2 class="ueberschrift-abschnitt">Rechenschaft-Import</h2>{/if}
	<p class="mt-1 text-sm text-leise">
		Nur in eine <b>frisch eingerichtete, leere</b> Instanz – ohne Kunden, Artikel, Rechnungen, Ausgaben,
		Anlagen und Finanzierungen. Die Standard-Einstellungen der neuen Instanz werden durch die aus dem
		Export ersetzt. Zusammenführen mit vorhandenen Daten ist nicht vorgesehen, weil sonst Rechnungsnummern
		doppelt vergeben sein könnten.
	</p>
	<div class="mt-4 flex flex-wrap items-center gap-3">
		<Ablagefeld
			klasse="w-full"
			accept=".zip,application/zip"
			bind:dateien={datei}
			text="Rechenschaft-Export (.zip) hierher ziehen"
		/>
		<button
			type="button"
			disabled={laeuft || !datei?.length}
			onclick={hochladen}
			class={nurImport && !vorschau ? 'knopf-primaer' : 'knopf-sekundaer'}
		>
			{laeuft ? `Lade hoch … ${Math.round(fortschritt * 100)} %` : 'Hochladen & prüfen'}
		</button>
	</div>
	{#if uploadFehler}<Hinweis art="fehler" text={uploadFehler} />{/if}
	{#if fehler}<Hinweis art="fehler" text={fehler} />{/if}
	<form
		method="POST"
		action={aktion('vollVorschau')}
		use:enhance={fertig}
		bind:this={vorschauFormular}
		class="hidden"
	>
		<input type="hidden" name="sitzung" value={sitzung} />
	</form>

	{#if ergebnis}
		<p class="mt-4 rounded-md bg-stein p-3 text-sm text-stein-text">
			✓ Import abgeschlossen: {summe(ergebnis)} Datensätze, davon {ergebnis.rechnungen ?? 0} Rechnungen,
			{ergebnis.ausgaben ?? 0} Ausgaben und {ergebnis.dateien ?? 0} Dateien.
			<a href={resolve('/')} class="underline">Zur Übersicht</a>
		</p>
	{:else if vorschau}
		<div class="mt-4 rounded-lg border border-linie p-4 text-sm">
			<p class="font-semibold">
				Export {vorschau.manifest?.erstelltAm
					? `vom ${new Date(vorschau.manifest.erstelltAm).toLocaleString('de-DE')}`
					: ''}{vorschau.manifest?.app ? ` (Version ${vorschau.manifest.app})` : ''} · {vorschau.dateien}
				Dateien
			</p>
			{#if vorschau.tabellen.length}
				<ul class="mt-2 grid gap-x-6 gap-y-1 text-leise md:grid-cols-2 lg:grid-cols-3">
					{#each vorschau.tabellen.filter((t) => t.zeilen) as t (t.name)}
						<li class="flex justify-between">
							<span>{t.name}</span><span class="tabular-nums">{t.zeilen}</span>
						</li>
					{/each}
				</ul>
			{/if}
			{#each vorschau.fehler as f (f)}<p class="mt-2 text-rot">✗ {f}</p>{/each}
			{#each vorschau.hinweise as h (h)}<p class="mt-1 text-klaeren">{h}</p>{/each}
			<form
				method="POST"
				action={aktion('vollImportieren')}
				class="mt-4"
				use:enhance={mitBestaetigung(
					'Export jetzt importieren? Die Standard-Einstellungen dieser Instanz werden ersetzt.',
					() => {
						laeuft = true;
						return fertig();
					}
				)}
			>
				<input type="hidden" name="sitzung" value={vorschau.sitzung} />
				<button disabled={vorschau.fehler.length > 0 || laeuft} class="knopf-primaer"
					>{laeuft ? 'Importiere …' : 'Importieren'}</button
				>
			</form>
		</div>
	{/if}
</section>
