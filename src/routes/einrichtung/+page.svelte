<script lang="ts">
	import Einstieg from '#lib/components/Einstieg.svelte';
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { desktop } from '#lib/desktop.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const w = $derived(form?.werte ?? {});
	const feld = 'mt-1 feld';

	// Update-Suche fragt bei GitHub an – vor dem ersten Mal fragen (nur in der Desktop-App)
	let mitUpdates = $state(false);
	let updatesSuchen = $state(true);
	onMount(() => (mitUpdates = Boolean(desktop()?.aktualisierung)));
</script>

<svelte:head><title>Einrichtung · Rechenschaft</title></svelte:head>

<main class="flex min-h-screen items-center justify-center bg-seite p-4">
	<Einstieg>
		{#snippet seite()}<ol
				class="mt-5 flex flex-wrap gap-x-5 gap-y-1 md:mt-9 md:flex-col md:gap-y-3"
			>
				<li aria-current="step" class="font-semibold text-mint">
					<span class="mr-2 tabular-nums">1</span>Einrichtung
				</li>
				<li class="text-leiste-leise"><span class="mr-2 tabular-nums">2</span>Daten übernehmen</li>
			</ol>{/snippet}
		<form
			method="POST"
			use:enhance={() =>
				async ({ result, update }) => {
					if (mitUpdates && (result.type === 'redirect' || result.type === 'success'))
						await desktop()?.aktualisierung?.setzeAutomatisch(updatesSuchen);
					await update();
				}}
			class="space-y-4"
		>
			<div>
				<h1 class="ueberschrift-seite">Willkommen bei Rechenschaft</h1>
				<p class="mt-1 text-sm text-leise">
					Einmalige Einrichtung. Im nächsten Schritt kannst du vorhandene Daten übernehmen – ein
					Rechenschaft-Export bringt auch Firmendaten und Nummernkreise mit, beim invoiz-Import
					werden die Nummern automatisch weitergezählt.
				</p>
			</div>
			{#if data.wiederherstellungsFehler}
				<div role="alert" class="rounded-md bg-klaeren-hell p-3 text-sm text-klaeren">
					<p class="font-semibold">Die Wiederherstellung wurde nicht übernommen.</p>
					<p class="mt-1">
						{data.wiederherstellungsFehler} Deine Sicherung ist unverändert. Du kannst es gleich noch
						einmal versuchen.
					</p>
				</div>
			{/if}
			<p class="rounded-md border border-linie bg-flaeche-2 p-3 text-sm text-stone-700">
				Neuer Rechner, Daten aus einer Rechenschaft-Sicherung?
				<a
					href={resolve('/einrichtung/wiederherstellen')}
					class="font-semibold text-teal-700 hover:underline"
					>Aus einer Sicherung wiederherstellen</a
				>
			</p>
			{#if form?.fehler}
				<ul role="alert" class="list-inside list-disc rounded bg-rot-hell p-3 text-sm text-rot">
					{#each form.fehler as f (f)}<li>{f}</li>{/each}
				</ul>
			{/if}
			<label class="feld-label"
				>Firmenname<input
					name="firmenname"
					required
					value={w.firmenname ?? ''}
					class={feld}
				/></label
			>
			<div class="grid grid-cols-2 gap-3">
				<label class="feld-label"
					>Vorname<input name="inhaberVorname" value={w.inhaberVorname ?? ''} class={feld} /></label
				>
				<label class="feld-label"
					>Nachname<input
						name="inhaberNachname"
						value={w.inhaberNachname ?? ''}
						class={feld}
					/></label
				>
			</div>
			<label class="feld-label"
				>E-Mail<input
					name="email"
					type="email"
					required
					value={w.email ?? ''}
					class={feld}
				/></label
			>
			<fieldset class="grid gap-3 border-t border-linie pt-4 sm:grid-cols-2 lg:grid-cols-3">
				<label class="feld-label"
					>Nächste Rechnungs-Nr.<input
						name="naechsteRechnungsnummer"
						type="number"
						min="1"
						value={w.naechsteRechnungsnummer ?? '1'}
						class={feld}
					/></label
				>
				<label class="feld-label"
					>Nächste Kunden-Nr.<input
						name="naechsteKundennummer"
						type="number"
						min="1"
						value={w.naechsteKundennummer ?? '10000'}
						class={feld}
					/></label
				>
				<label class="feld-label"
					>Kleinunternehmer seit<input
						name="kleinunternehmerSeit"
						type="date"
						value={w.kleinunternehmerSeit ?? ''}
						required
						class={feld}
					/></label
				>
			</fieldset>
			{#if mitUpdates}
				<label class="flex items-start gap-2 border-t border-linie pt-4 text-sm text-stone-700">
					<input
						type="checkbox"
						bind:checked={updatesSuchen}
						class="mt-0.5 rounded border-linie-stark"
					/>
					<span
						><strong>Automatisch nach Updates suchen.</strong> Rechenschaft fragt dazu regelmäßig bei
						GitHub (github.com) nach der neuesten Version; aus deiner Buchhaltung wird nichts übertragen.
						Änderbar unter Einstellungen → Updates.</span
					>
				</label>
			{/if}
			<button class="knopf-primaer">Einrichten</button>
		</form></Einstieg
	>
</main>
