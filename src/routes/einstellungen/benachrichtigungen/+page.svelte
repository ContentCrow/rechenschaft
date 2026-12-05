<script lang="ts">
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { setzeTon, spieleTon, tonAn } from '#lib/benachrichtigungClient.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const e = $derived(data.einstellungen);
	let ton = $state(false);
	onMount(() => (ton = tonAn()));
	const karte = 'rounded-lg bg-white p-4 shadow-sm md:p-6';
</script>

<svelte:head><title>Benachrichtigungen · Einstellungen · Rechenschaft</title></svelte:head>

<div class="mx-auto max-w-3xl space-y-6">
	<form
		method="POST"
		action={aktion('speichern')}
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
		class={karte}
	>
		<h2 class="ueberschrift-abschnitt">Benachrichtigungen</h2>
		<p class="mt-1 text-sm text-stone-600">
			Erscheinen in der Glocke und als Systemmeldung. Geprüft wird alle 15 Minuten, solange
			Rechenschaft läuft.
		</p>
		<label class="mt-4 flex items-center gap-2 text-sm font-medium">
			<input type="checkbox" name="aktiv" checked={e.aktiv} class="rounded border-stone-300" />
			Benachrichtigungen aktiv
		</label>
		<fieldset class="mt-3 space-y-2 pl-6 text-sm">
			<legend class="sr-only">Arten</legend>
			<label class="flex items-center gap-2"
				><input
					type="checkbox"
					name="rechnungen"
					checked={e.rechnungen}
					class="rounded border-stone-300"
				/>
				Überfällige Rechnungen</label
			>
			<label class="flex items-center gap-2"
				><input type="checkbox" name="todos" checked={e.todos} class="rounded border-stone-300" />
				To-dos: heute fällig und überfällig</label
			>
			<label class="block pt-2 font-medium text-stone-700"
				>Wiederholung bei Überfälligem
				<select name="wiederholung" class="mt-1 block rounded-md border-stone-300 text-sm">
					{#each Object.entries(data.wiederholungen) as [wert, text] (wert)}<option
							value={wert}
							selected={e.wiederholung === wert}>{text}</option
						>{/each}
				</select>
			</label>
		</fieldset>
		<div class="mt-4 flex items-center gap-3">
			<button class="knopf-primaer">Speichern</button>
			{#if form && 'gespeichert' in form}<Hinweis />{/if}
			{#if form && 'fehler' in form}<Hinweis art="fehler" text={String(form.fehler)} />{/if}
		</div>
	</form>

	<section class={karte}>
		<h2 class="ueberschrift-abschnitt">Zustellung</h2>
		<p class="mt-2 text-sm text-stone-600">
			Als Systembenachrichtigung – ohne Push-Dienst, nichts verlässt den Rechner. Erlauben oder
			stummschalten lässt sie sich in den Benachrichtigungseinstellungen des Betriebssystems. In der
			Glocke steht ohnehin alles.
		</p>
		<label class="mt-3 flex items-center gap-2 text-sm"
			><input
				type="checkbox"
				class="rounded border-stone-300"
				checked={ton}
				onchange={(ev) => {
					ton = ev.currentTarget.checked;
					setzeTon(ton);
					if (ton) spieleTon();
				}}
			/> Ton bei neuen Benachrichtigungen, solange Rechenschaft geöffnet ist</label
		>
		<form method="POST" action={aktion('test')} use:enhance class="mt-4">
			<button class="knopf-sekundaer">Testbenachrichtigung senden</button>
			{#if form && 'test' in form}
				<span class="ml-2 text-sm text-stone-600"
					>{form.gesendet
						? 'als Systembenachrichtigung angezeigt'
						: 'in der Glocke – das Betriebssystem zeigt keine Benachrichtigungen an'}</span
				>
			{/if}
		</form>
	</section>
</div>
