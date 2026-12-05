<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Snippet } from 'svelte';
	import { enhance } from '$app/forms';

	/**
	 * Warn-Dialog für endgültige Aktionen (Daten zurücksetzen, Konto löschen). Abschicken erst,
	 * wenn das Bestätigungswort getippt und der Export bestätigt ist. Der Server prüft das Wort erneut.
	 */
	let {
		titel,
		wort,
		aktion,
		knopf,
		fehler = null,
		inhalt,
		versteckt = {}
	}: {
		titel: string;
		wort: string;
		aktion: string;
		knopf: string;
		fehler?: string | null;
		inhalt: Snippet;
		versteckt?: Record<string, string | number>;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let eingabe = $state('');
	let verstanden = $state(false);
	let sendet = $state(false);
	const bereit = $derived(eingabe.trim() === wort && verstanden);

	export function oeffnen() {
		eingabe = '';
		verstanden = false;
		dialog?.showModal();
	}
</script>

<dialog
	bind:this={dialog}
	class="m-auto w-full max-w-lg rounded-xl bg-white p-0 text-stone-900 shadow-xl backdrop:bg-black/60"
	aria-labelledby="gefahr-titel"
>
	<form
		method="POST"
		action={aktion}
		use:enhance={() => {
			sendet = true;
			return async ({ update }) => {
				await update({ reset: false });
				sendet = false;
			};
		}}
		class="space-y-4 p-6"
	>
		{#each Object.entries(versteckt) as [k, v] (k)}<input type="hidden" name={k} value={v} />{/each}
		<h2 id="gefahr-titel" class="flex items-center gap-2 text-lg font-semibold text-red-700">
			<span aria-hidden="true" class="text-2xl">⚠</span>
			{titel}
		</h2>
		<div class="space-y-2 rounded-md border-2 border-red-300 bg-red-50 p-4 text-sm text-red-900">
			<p class="font-semibold">
				Das kann nicht rückgängig gemacht werden. Die Daten lassen sich danach nicht
				wiederherstellen.
			</p>
			{@render inhalt()}
			<p>
				<strong>Vorher exportieren:</strong>
				<a href={resolve('/einstellungen/import')} class="underline"
					>Einstellungen → Import &amp; Export</a
				> → „Rechenschaft-Export“ (alle Daten und Dokumente als ZIP).
			</p>
		</div>
		<label class="flex items-start gap-2 text-sm">
			<input type="checkbox" bind:checked={verstanden} class="mt-0.5 rounded border-stone-300" />
			Ich habe meine Daten exportiert oder brauche sie nicht mehr.
		</label>
		<label class="block text-sm font-medium text-stone-700"
			>Zur Bestätigung <code class="rounded bg-stone-100 px-1 font-semibold">{wort}</code> eintippen
			<input
				name="bestaetigung"
				bind:value={eingabe}
				autocomplete="off"
				spellcheck="false"
				class="mt-1 feld"
			/>
		</label>
		{#if fehler}<p class="text-sm text-red-700" role="alert">{fehler}</p>{/if}
		<div class="flex justify-end gap-3">
			<button type="button" class="knopf-sekundaer" onclick={() => dialog?.close()}
				>Abbrechen</button
			>
			<button disabled={!bereit || sendet} class="knopf bg-gefahr disabled:opacity-40"
				>{sendet ? 'Bitte warten …' : knopf}</button
			>
		</div>
	</form>
</dialog>
