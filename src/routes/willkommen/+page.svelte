<script lang="ts">
	import Einstieg from '#lib/components/Einstieg.svelte';
	import { resolve } from '$app/paths';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import VollExportImport from '#lib/components/VollExportImport.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { desktop } from '#lib/desktop.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	const ordnerWahl = typeof window !== 'undefined' && Boolean(desktop()?.waehleOrdner);
	let weg = $state<'auswahl' | 'export' | 'ordner'>(
		untrack(() =>
			form && ('ordner' in form || 'ordnerFehler' in form) ? 'ordner' : form ? 'export' : 'auswahl'
		)
	);
	let pruefForm: HTMLFormElement | undefined = $state();
	let pfad = $state(untrack(() => (form && 'ordner' in form ? (form.ordner?.pfad ?? '') : '')));
	let laeuft = $state(false);
	const ordner = $derived(form && 'ordner' in form ? form.ordner : null);

	async function waehle() {
		const gewaehlt = await desktop()?.waehleOrdner?.(
			'Datenordner der bisherigen Rechenschaft wählen'
		);
		if (!gewaehlt) return;
		pfad = gewaehlt;
		await Promise.resolve();
		pruefForm?.requestSubmit();
	}
	const karte = 'block w-full p-4 text-left hover:bg-teal-50 focus-visible:outline-offset-[-3px]';
</script>

<svelte:head><title>Willkommen · Rechenschaft</title></svelte:head>

<main class="flex min-h-full items-start justify-center p-3 md:p-6 md:pt-16">
	<Einstieg>
		{#snippet seite()}<ol
				class="mt-5 flex flex-wrap gap-x-5 gap-y-1 md:mt-9 md:flex-col md:gap-y-3"
			>
				<li class="text-leiste-leise"><span class="mr-2 tabular-nums">1</span>Einrichtung</li>
				<li aria-current="step" class="font-semibold text-mint">
					<span class="mr-2 tabular-nums">2</span>Daten übernehmen
				</li>
			</ol>{/snippet}
		<div role="dialog" aria-labelledby="titel">
			<h1 id="titel" class="ueberschrift-seite">Wie möchtest du beginnen?</h1>
			<p class="mt-1 text-sm text-leise">
				Dein Zugang ist eingerichtet. Du kannst leer anfangen oder vorhandene Daten übernehmen – das
				geht später auch noch unter Einstellungen → Import & Export.
			</p>

			{#if weg === 'auswahl'}
				<div
					class="mt-6 divide-y divide-linie overflow-hidden rounded-lg border border-linie-stark"
				>
					<a href={resolve('/einstellungen')} class={karte}>
						<span class="mb-1 knopf-primaer">Neu beginnen</span>
						<span class="block text-sm text-leise"
							>Firmendaten, Bankverbindung und Nummernkreise eintragen.</span
						>
					</a>
					{#if ordnerWahl}
						<button type="button" class={karte} onclick={() => (weg = 'ordner')}>
							<span class="font-semibold">Von der bisherigen Rechenschaft übernehmen</span>
							<span class="block text-sm text-leise"
								>Umzug von der Server-Version (Docker): den kopierten Datenordner wählen – alle
								Daten, Einstellungen und Belege, mit Abgleich aller Summen.</span
							>
						</button>
					{/if}
					<button type="button" class={karte} onclick={() => (weg = 'export')}>
						<span class="font-semibold">Rechenschaft-Import</span>
						<span class="block text-sm text-leise"
							>Umzug von einer anderen Rechenschaft-Instanz: alle Daten, Einstellungen und Belege
							aus der Export-ZIP übernehmen.</span
						>
					</button>
					<form method="POST" action="?/beispieldaten" use:enhance>
						<button class={karte}>
							<span class="font-semibold">Mit Beispieldaten ausprobieren</span>
							<span class="block text-sm text-leise"
								>Erfundene Kunden, Rechnungen, Ausgaben und Belege zum Kennenlernen. Die
								Firmenangaben werden dabei mit Beispielwerten gefüllt; unter Einstellungen → Konto
								&amp; Daten lässt sich alles wieder zurücksetzen.</span
							>
						</button>
					</form>
					<a href={resolve('/einstellungen/import')} class={karte}>
						<span class="font-semibold">Aus einem anderen Programm übernehmen</span>
						<span class="block text-sm text-leise"
							>invoiz-Exporte, die bisherige EÜR-Tabelle oder die Importvorlage für andere
							Programme.</span
						>
					</a>
				</div>
			{:else if weg === 'ordner'}
				<div class="mt-6 space-y-4 text-sm">
					<ol class="list-inside list-decimal space-y-1 text-stone-700">
						<li>
							Die Server-Version anhalten (<code>docker compose stop</code>), damit nichts mehr
							hineinschreibt.
						</li>
						<li>
							Den Datenordner (mit <code>rechenschaft.db</code> und <code>dateien/</code>) auf
							diesen Rechner kopieren, z. B. per USB-Stick.
						</li>
						<li>Hier den kopierten Ordner wählen. Der Ordner selbst bleibt unverändert.</li>
					</ol>
					<form method="POST" action="?/ordnerPruefen" use:enhance bind:this={pruefForm}>
						<input type="hidden" name="pfad" value={pfad} />
						<button
							type="button"
							class={ordner && !ordner.fehler.length ? 'knopf-sekundaer' : 'knopf-primaer'}
							onclick={waehle}>Datenordner wählen …</button
						>
						{#if pfad}<span class="ml-2 break-all text-leise">{pfad}</span>{/if}
					</form>
					{#if ordner}
						{#if ordner.fehler.length}
							<Hinweis art="fehler" text={ordner.fehler.join(' ')} />
						{:else}
							<form
								method="POST"
								action="?/ordnerUebernehmen"
								use:enhance={() => {
									laeuft = true;
									return async ({ update }) => {
										await update();
										laeuft = false;
									};
								}}
								class="space-y-3 rounded-lg border border-linie p-4"
							>
								<input type="hidden" name="pfad" value={ordner.pfad} />
								<p class="font-semibold">Gefunden:</p>
								{#each ordner.firmen as f, i (f.id)}
									<label class="flex items-center gap-2">
										<input
											type="radio"
											name="firma"
											value={f.id}
											checked={i === 0}
											class="border-linie-stark"
										/>
										{f.name} – {f.kunden} Kunden, {f.rechnungen} Rechnungen
									</label>
								{/each}
								<p class="text-leise">
									Rechenschaft übernimmt alles in einem Schritt und vergleicht danach Rechnungen,
									Belege (Prüfsummen), offene Posten, EÜR und DATEV mit dem Original. Stimmt etwas
									nicht, wird nichts gespeichert.
								</p>
								<button class="knopf-primaer" disabled={laeuft}
									>{laeuft ? 'Wird übernommen …' : 'Übernehmen'}</button
								>
							</form>
						{/if}
					{/if}
					{#if form && 'ordnerFehler' in form && form.ordnerFehler}
						<Hinweis art="fehler" text={form.ordnerFehler} />
					{/if}
					<button type="button" class="knopf-sekundaer" onclick={() => (weg = 'auswahl')}
						>Zurück zur Auswahl</button
					>
				</div>
			{:else}
				<div class="mt-6">
					<VollExportImport
						nurImport
						vorschau={form && 'vollVorschau' in form ? (form.vollVorschau ?? null) : null}
						ergebnis={null}
						fehler={form && 'vollFehler' in form ? (form.vollFehler ?? null) : null}
					/>
					<button type="button" class="mt-4 knopf-sekundaer" onclick={() => (weg = 'auswahl')}
						>Zurück zur Auswahl</button
					>
				</div>
			{/if}
		</div>
	</Einstieg>
</main>
