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
	const uid = $props.id();
</script>

<dialog bind:this={dialog} class="m-auto w-[92vw] max-w-lg fenster" aria-labelledby="{uid}-titel">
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
		class="space-y-4"
	>
		{#each Object.entries(versteckt) as [k, v] (k)}<input type="hidden" name={k} value={v} />{/each}
		<h2 id="{uid}-titel" class="flex items-center gap-2 ueberschrift-abschnitt text-rot">
			<span aria-hidden="true" class="text-2xl">⚠</span>
			{titel}
		</h2>
		<div class="space-y-2 rounded-md border-2 border-rot bg-rot-hell p-4 text-sm text-rot">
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
			<input type="checkbox" bind:checked={verstanden} class="mt-0.5 rounded border-linie-stark" />
			Ich habe meine Daten exportiert oder brauche sie nicht mehr.
		</label>
		<label class="feld-label"
			>Zur Bestätigung <code class="rounded bg-stein px-1 font-semibold">{wort}</code> eintippen
			<input
				name="bestaetigung"
				bind:value={eingabe}
				autocomplete="off"
				spellcheck="false"
				class="mt-1 feld"
			/>
		</label>
		{#if fehler}<p class="text-sm text-rot" role="alert">{fehler}</p>{/if}
		<div class="flex flex-wrap justify-end gap-3">
			<button type="button" class="knopf-sekundaer" onclick={() => dialog?.close()}
				>Abbrechen</button
			>
			<button disabled={!bereit || sendet} class="knopf bg-gefahr whitespace-normal"
				>{sendet ? 'Bitte warten …' : knopf}</button
			>
		</div>
	</form>
</dialog>
