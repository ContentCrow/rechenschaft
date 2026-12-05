<script lang="ts">
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { MODULE, type Modul } from '#lib/domain/module.js';
	import { TABELLEN, type Tabelle } from '#lib/domain/tabellen.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	const module = Object.entries(MODULE) as [Modul, { titel: string; text: string }][];
	const tabellen = Object.keys(TABELLEN) as Tabelle[];
</script>

<svelte:head><title>Funktionen & Ansicht · Einstellungen · Rechenschaft</title></svelte:head>

<form
	method="POST"
	action={aktion('speichern')}
	use:enhance={() =>
		async ({ update }) =>
			update({ reset: false })}
	class="mx-auto max-w-3xl rounded-lg bg-white p-4 shadow-sm md:p-6"
>
	<h2 class="ueberschrift-abschnitt">Funktionen ein- und ausblenden</h2>
	<p class="mt-1 text-sm text-stone-600">
		Ausgeblendete Funktionen verschwinden aus Menü, Reitern und Übersicht. Vorhandene Daten bleiben
		erhalten und zählen weiter – Anlagen und Finanzierungen z. B. auch ausgeblendet in der EÜR.
	</p>
	<ul class="mt-4 divide-y divide-stone-100">
		{#each module as [m, info] (m)}
			<li>
				<label class="flex items-start gap-3 py-3">
					<input
						type="checkbox"
						name={m}
						checked={page.data.module?.[m] ?? true}
						class="mt-0.5 rounded border-stone-300"
					/>
					<span class="text-sm">
						<span class="font-medium">{info.titel}</span>
						<span class="block text-stone-500">{info.text}</span>
					</span>
				</label>
			</li>
		{/each}
	</ul>
	<div class="mt-4 flex items-center gap-3">
		<button class="knopf-primaer">Speichern</button>
		{#if form && 'gespeichert' in form}<Hinweis />{/if}
	</div>
</form>

<form
	method="POST"
	action={aktion('spalten')}
	use:enhance={() =>
		async ({ update }) =>
			update({ reset: false })}
	class="mx-auto mt-6 max-w-3xl rounded-lg bg-white p-4 shadow-sm md:p-6"
>
	<h2 class="ueberschrift-abschnitt">Tabellenspalten</h2>
	<p class="mt-1 text-sm text-stone-600">
		Welche Spalten die Tabellen am Computer zeigen. Nummer bzw. Name sind immer sichtbar; die
		Kachelansicht auf dem Handy bleibt unverändert.
	</p>
	<div class="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
		{#each tabellen as t (t)}
			<fieldset>
				<legend class="text-sm font-semibold">{TABELLEN[t].titel}</legend>
				{#each TABELLEN[t].spalten as sp (sp.key)}
					<label class="mt-1 flex items-center gap-2 text-sm"
						><input
							type="checkbox"
							name="{t}.{sp.key}"
							checked={!(page.data.ausgeblendeteSpalten?.[t] ?? []).includes(sp.key)}
							class="rounded border-stone-300"
						/>{sp.label}</label
					>
				{/each}
			</fieldset>
		{/each}
	</div>
	<div class="mt-4 flex items-center gap-3">
		<button class="knopf-primaer">Speichern</button>
		{#if form && 'spaltenGespeichert' in form}<Hinweis />{/if}
	</div>
</form>
