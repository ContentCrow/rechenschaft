<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { desktop } from '#lib/desktop.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const w = $derived(form?.werte ?? {});
	const feld = 'mt-1 w-full rounded-md border-stone-300';

	// Update-Suche fragt bei GitHub an – vor dem ersten Mal fragen (nur in der Desktop-App)
	let mitUpdates = $state(false);
	let updatesSuchen = $state(true);
	onMount(() => (mitUpdates = Boolean(desktop()?.aktualisierung)));
</script>

<svelte:head><title>Einrichtung · Rechenschaft</title></svelte:head>

<main class="flex min-h-screen items-center justify-center bg-seite p-4">
	<form
		method="POST"
		use:enhance={() =>
			async ({ result, update }) => {
				if (mitUpdates && (result.type === 'redirect' || result.type === 'success'))
					await desktop()?.aktualisierung?.setzeAutomatisch(updatesSuchen);
				await update();
			}}
		class="w-full max-w-2xl space-y-5 rounded-xl bg-white p-6 shadow-sm sm:p-8"
	>
		<div>
			<h1 class="text-2xl font-semibold text-stone-900">Willkommen bei Rechenschaft</h1>
			<p class="mt-1 text-sm text-stone-600">
				Einmalige Einrichtung. Im nächsten Schritt kannst du vorhandene Daten übernehmen – ein
				Rechenschaft-Export bringt auch Firmendaten und Nummernkreise mit, beim invoiz-Import werden
				die Nummern automatisch weitergezählt.
			</p>
		</div>
		{#if data.wiederherstellungsFehler}
			<div role="alert" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
				<p class="font-medium">Die Wiederherstellung wurde nicht übernommen.</p>
				<p class="mt-1">
					{data.wiederherstellungsFehler} Deine Sicherung ist unverändert. Du kannst es gleich noch einmal
					versuchen.
				</p>
			</div>
		{/if}
		<p class="rounded-md border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700">
			Neuer Rechner, Daten aus einer Rechenschaft-Sicherung?
			<a
				href={resolve('/einrichtung/wiederherstellen')}
				class="font-medium text-teal-700 hover:underline">Aus einer Sicherung wiederherstellen</a
			>
		</p>
		{#if form?.fehler}
			<ul class="list-inside list-disc rounded bg-red-50 p-3 text-sm text-red-700">
				{#each form.fehler as f (f)}<li>{f}</li>{/each}
			</ul>
		{/if}
		<label class="block text-sm font-medium text-stone-700"
			>Firmenname<input name="firmenname" required value={w.firmenname ?? ''} class={feld} /></label
		>
		<div class="grid grid-cols-2 gap-3">
			<label class="block text-sm font-medium text-stone-700"
				>Vorname<input name="inhaberVorname" value={w.inhaberVorname ?? ''} class={feld} /></label
			>
			<label class="block text-sm font-medium text-stone-700"
				>Nachname<input
					name="inhaberNachname"
					value={w.inhaberNachname ?? ''}
					class={feld}
				/></label
			>
		</div>
		<label class="block text-sm font-medium text-stone-700"
			>E-Mail<input name="email" type="email" required value={w.email ?? ''} class={feld} /></label
		>
		<fieldset class="grid gap-3 border-t border-stone-200 pt-4 sm:grid-cols-3">
			<label class="block text-sm font-medium text-stone-700"
				>Nächste Rechnungs-Nr.<input
					name="naechsteRechnungsnummer"
					type="number"
					min="1"
					value={w.naechsteRechnungsnummer ?? '1'}
					class={feld}
				/></label
			>
			<label class="block text-sm font-medium text-stone-700"
				>Nächste Kunden-Nr.<input
					name="naechsteKundennummer"
					type="number"
					min="1"
					value={w.naechsteKundennummer ?? '10000'}
					class={feld}
				/></label
			>
			<label class="block text-sm font-medium text-stone-700"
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
			<label class="flex items-start gap-2 border-t border-stone-200 pt-4 text-sm text-stone-700">
				<input
					type="checkbox"
					bind:checked={updatesSuchen}
					class="mt-0.5 rounded border-stone-300"
				/>
				<span
					><strong>Automatisch nach Updates suchen.</strong> Rechenschaft fragt dazu regelmäßig bei GitHub
					(github.com) nach der neuesten Version; aus deiner Buchhaltung wird nichts übertragen. Änderbar
					unter Einstellungen → Updates.</span
				>
			</label>
		{/if}
		<button class="w-full rounded-md bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800"
			>Einrichten</button
		>
	</form>
</main>
