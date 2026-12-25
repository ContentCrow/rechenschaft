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
	const karte = 'blatt p-4 md:p-6';
</script>

<svelte:head><title>Benachrichtigungen · Einstellungen · Rechenschaft</title></svelte:head>

<div class="max-w-3xl space-y-6">
	<form
		method="POST"
		action={aktion('speichern')}
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
		class={karte}
	>
		<h2 class="ueberschrift-abschnitt">Benachrichtigungen</h2>
		<p class="mt-1 text-sm text-leise">
			Erscheinen in der Glocke und als Systemmeldung. Geprüft wird alle 15 Minuten, solange
			Rechenschaft läuft.
		</p>
		<label class="mt-4 flex items-center gap-2 text-sm font-semibold">
			<input type="checkbox" name="aktiv" checked={e.aktiv} class="rounded border-linie-stark" />
			Benachrichtigungen aktiv
		</label>
		<fieldset class="mt-3 space-y-2 pl-6 text-sm">
			<legend class="sr-only">Arten</legend>
			<label class="flex items-center gap-2"
				><input
					type="checkbox"
					name="rechnungen"
					checked={e.rechnungen}
					class="rounded border-linie-stark"
				/>
				Überfällige Rechnungen</label
			>
			<label class="flex items-center gap-2"
				><input type="checkbox" name="todos" checked={e.todos} class="rounded border-linie-stark" />
				To-dos: heute fällig und überfällig</label
			>
			<label class="feld-label pt-2"
				>Wiederholung bei Überfälligem
				<select name="wiederholung" class="mt-1 block feld w-auto max-w-full pr-9">
					{#each Object.entries(data.wiederholungen) as [wert, text] (wert)}<option
							value={wert}
							selected={e.wiederholung === wert}>{text}</option
						>{/each}
				</select>
			</label>
		</fieldset>
		<div class="mt-4 flex flex-wrap items-center gap-3">
			<button class="knopf-primaer">Benachrichtigungen speichern</button>
			{#if form && 'gespeichert' in form}<Hinweis />{/if}
			{#if form && 'fehler' in form}<Hinweis art="fehler" text={String(form.fehler)} />{/if}
		</div>
	</form>

	<section class={karte}>
		<h2 class="ueberschrift-abschnitt">Zustellung</h2>
		<p class="mt-2 text-sm text-leise">
			Als Systembenachrichtigung – ohne Push-Dienst, nichts verlässt den Rechner. Erlauben oder
			stummschalten lässt sie sich in den Benachrichtigungseinstellungen des Betriebssystems. In der
			Glocke steht ohnehin alles.
		</p>
		<label class="mt-3 flex items-center gap-2 text-sm"
			><input
				type="checkbox"
				class="rounded border-linie-stark"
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
				<span class="ml-2 text-sm text-leise"
					>{form.gesendet
						? 'als Systembenachrichtigung angezeigt'
						: 'in der Glocke – das Betriebssystem zeigt keine Benachrichtigungen an'}</span
				>
			{/if}
		</form>
	</section>
</div>
