<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { formatDatum, heuteIso } from '#lib/domain/datum.js';
	import { TODO_FARBEN, farbeVon } from '#lib/domain/todoFarben.js';
	import FarbAuswahl from '#lib/components/FarbAuswahl.svelte';

	type T = {
		id: number;
		titel: string;
		beschreibung: string;
		faelligAm: string | null;
		status: string;
		quelle: string;
		rechnungId: number | null;
		vereinbarungId: number | null;
		farbe: string | null;
		notizId: number | null;
		notizDatum: string | null;
		erledigtAm: Date | null;
		gewerblich: boolean;
		kundeName?: string;
	};
	let { todos, fehler = null }: { todos: T[]; fehler?: string | null } = $props();
	const heute = heuteIso();
	const offen = $derived(todos.filter((t) => t.status !== 'erledigt'));
	const erledigt = $derived(
		todos
			.filter((t) => t.status === 'erledigt')
			.sort((a, b) => (b.erledigtAm?.getTime() ?? 0) - (a.erledigtAm?.getTime() ?? 0))
	);
	let farbe = $state<string | null>(null);
	const feld = 'h-10 rounded-md border-stone-300 text-sm';
</script>

{#snippet zeile(t: T)}
	{@const f = farbeVon(t)}
	<li
		class="flex items-start gap-3 border-t border-l-4 border-t-stone-100 py-2 pl-2 first:border-t-0 {f
			? TODO_FARBEN[f].karte
			: 'border-l-transparent'}"
	>
		<form method="POST" action={aktion('todoVerschieben')} use:enhance class="pt-0.5">
			<input type="hidden" name="id" value={t.id} />
			<input type="hidden" name="status" value={t.status === 'erledigt' ? 'offen' : 'erledigt'} />
			<button
				class="flex size-5 items-center justify-center rounded border bg-white {t.status ===
				'erledigt'
					? 'border-teal-700 bg-teal-700 text-white'
					: 'border-stone-400 hover:border-teal-700'}"
				aria-label={t.status === 'erledigt' ? 'Wieder öffnen' : 'Erledigt'}
				>{t.status === 'erledigt' ? '✓' : ''}</button
			>
		</form>
		<div class="min-w-0 flex-1 text-sm">
			<p class={t.status === 'erledigt' ? 'text-stone-400 line-through' : 'font-medium'}>
				{t.titel}{#if t.status === 'in_arbeit'}<span
						class="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">in Arbeit</span
					>{/if}
			</p>
			{#if t.beschreibung}<p class="text-xs whitespace-pre-line text-stone-500">
					{t.beschreibung}
				</p>{/if}
			<p class="flex flex-wrap gap-x-3 text-xs text-stone-500">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- Reiter „Notizen“ der aktuellen Kundenseite -->
				{#if t.notizId && t.notizDatum}<a
						href="{page.url.pathname}?tab=notizen#notiz-{t.notizId}"
						class="text-teal-700 hover:underline">Notiz vom {formatDatum(t.notizDatum)}</a
					>{/if}
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{#if t.status === 'erledigt' && t.erledigtAm}<span
						>erledigt am {formatDatum(t.erledigtAm.toISOString().slice(0, 10))}</span
					>{/if}
			</p>
		</div>
		{#if t.faelligAm && t.status !== 'erledigt'}<span
				class="text-xs whitespace-nowrap tabular-nums {t.faelligAm < heute
					? 'font-semibold text-red-700'
					: 'text-stone-500'}">{formatDatum(t.faelligAm)}</span
			>{/if}
		{#if t.rechnungId}
			<a
				href={resolve(`rechnungen/${t.rechnungId}`)}
				class="text-xs whitespace-nowrap text-teal-700 hover:underline">zur Rechnung</a
			>
		{:else if t.vereinbarungId && t.gewerblich && t.status !== 'erledigt'}
			<form method="POST" action={aktion('rechnungAusTodo')} use:enhance>
				<input type="hidden" name="id" value={t.id} /><button
					class="text-xs whitespace-nowrap text-teal-700 hover:underline">Rechnung erstellen</button
				>
			</form>
		{/if}
		<form
			method="POST"
			action={aktion('todoLoeschen')}
			use:enhance={mitBestaetigung('To-do löschen?')}
		>
			<input type="hidden" name="id" value={t.id} /><button
				class="flex size-7 items-center justify-center rounded-full bg-white text-xs text-stone-500 shadow-md ring-1 ring-stone-200 hover:text-red-700 hover:shadow-lg"
				aria-label="Löschen">✕</button
			>
		</form>
	</li>
{/snippet}

<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
	<h2 class="ueberschrift-abschnitt">To-dos</h2>
	<form
		method="POST"
		action={aktion('todoSpeichern')}
		use:enhance={() =>
			async ({ update, result }) => {
				await update();
				if (result.type === 'success') farbe = null;
			}}
		class="mt-4 flex flex-wrap items-center gap-2"
	>
		<input
			name="titel"
			required
			aria-label="Neues To-do"
			placeholder="Neues To-do"
			class="{feld} min-w-0 flex-1 basis-48"
		/>
		<input type="date" name="faelligAm" class={feld} aria-label="Fällig am" />
		<div class="flex w-full flex-wrap items-center justify-between gap-2">
			<FarbAuswahl bind:wert={farbe} />
			<button class="knopf-primaer h-10 px-5">Hinzufügen</button>
		</div>
	</form>
	{#if fehler}<p class="mt-2 text-sm text-red-700">{fehler}</p>{/if}
	<ul class="mt-4">
		{#each offen as t (t.id)}{@render zeile(t)}{:else}<li class="text-sm text-stone-500">
				Nichts offen.
			</li>{/each}
	</ul>
</section>

<details class="group rounded-lg bg-white p-4 shadow-sm md:p-6">
	<summary class="flex cursor-pointer list-none items-center gap-2 ueberschrift-abschnitt">
		<span class="text-sm text-stone-400 transition-transform group-open:rotate-90">▸</span>
		Erledigte To-dos <span class="text-sm font-normal text-stone-500">({erledigt.length})</span>
	</summary>
	<ul class="mt-4">
		{#each erledigt as t (t.id)}{@render zeile(t)}{:else}<li class="text-sm text-stone-500">
				Noch nichts erledigt.
			</li>{/each}
	</ul>
</details>
