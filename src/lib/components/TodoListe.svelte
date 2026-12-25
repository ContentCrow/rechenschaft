<script lang="ts">
	import Status from '#lib/components/Status.svelte';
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
	const feld = 'feld w-auto';
</script>

{#snippet zeile(t: T)}
	{@const f = farbeVon(t)}
	<li class="flex flex-wrap items-start gap-3 border-t border-linie py-2 first:border-t-0">
		<form method="POST" action={aktion('todoVerschieben')} use:enhance class="pt-0.5">
			<input type="hidden" name="id" value={t.id} />
			<input type="hidden" name="status" value={t.status === 'erledigt' ? 'offen' : 'erledigt'} />
			<button
				class="flex size-5 items-center justify-center rounded border {t.status === 'erledigt'
					? 'border-linie-stark bg-stein text-stein-text'
					: 'border-linie-stark hover:border-teal-700'}"
				aria-label={t.status === 'erledigt' ? 'Wieder öffnen' : 'Erledigt'}
				>{t.status === 'erledigt' ? '✓' : ''}</button
			>
		</form>
		<div class="min-w-0 flex-1 basis-40 text-sm wrap-anywhere">
			<p class={t.status === 'erledigt' ? 'text-leise line-through' : 'font-medium'}>
				{#if f}<span
						class="mr-2 inline-block size-2 rounded-full {TODO_FARBEN[f].punkt}"
						title={TODO_FARBEN[f].titel}
					></span>{/if}{t.titel}{#if t.status === 'in_arbeit'}
					<Status text="In Arbeit" status={['laeuft', 'halbkreis']} />{/if}
			</p>
			{#if t.beschreibung}<p class="text-klein whitespace-pre-line text-leise">
					{t.beschreibung}
				</p>{/if}
			<p class="flex flex-wrap gap-x-3 text-klein text-leise">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- Reiter „Notizen“ der aktuellen Kundenseite -->
				{#if t.notizId && t.notizDatum}<a
						href="{page.url.pathname}?tab=notizen#notiz-{t.notizId}"
						class="text-teal-800 hover:underline">Notiz vom {formatDatum(t.notizDatum)}</a
					>{/if}
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{#if t.status === 'erledigt' && t.erledigtAm}<span
						>erledigt am {formatDatum(t.erledigtAm.toISOString().slice(0, 10))}</span
					>{/if}
			</p>
		</div>
		{#if t.faelligAm && t.status !== 'erledigt'}<span
				class="text-klein whitespace-nowrap tabular-nums {t.faelligAm < heute
					? 'font-semibold text-rot'
					: 'text-leise'}"
				>{t.faelligAm < heute ? 'Überfällig · ' : ''}{formatDatum(t.faelligAm)}</span
			>{/if}
		{#if t.rechnungId}
			<a
				href={resolve(`rechnungen/${t.rechnungId}`)}
				class="text-klein whitespace-nowrap text-teal-800 hover:underline">zur Rechnung</a
			>
		{:else if t.vereinbarungId && t.gewerblich && t.status !== 'erledigt'}
			<form method="POST" action={aktion('rechnungAusTodo')} use:enhance>
				<input type="hidden" name="id" value={t.id} /><button
					class="text-klein whitespace-nowrap text-teal-800 hover:underline"
					>Rechnung erstellen</button
				>
			</form>
		{/if}
		<form
			method="POST"
			action={aktion('todoLoeschen')}
			use:enhance={mitBestaetigung('To-do löschen?')}
		>
			<input type="hidden" name="id" value={t.id} /><button
				class="knopf-symbol size-7 text-klein hover:border-rot hover:bg-rot-hell hover:text-rot"
				aria-label="To-do löschen">✕</button
			>
		</form>
	</li>
{/snippet}

<section class="blatt p-4 md:p-6">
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
			<button class="knopf-primaer">To-do hinzufügen</button>
		</div>
	</form>
	{#if fehler}<p class="mt-2 text-sm text-rot">{fehler}</p>{/if}
	<ul class="mt-4">
		{#each offen as t (t.id)}{@render zeile(t)}{:else}<li class="text-sm text-leise">
				Nichts offen.
			</li>{/each}
	</ul>
</section>

<details class="group blatt p-4 md:p-6">
	<summary class="flex cursor-pointer list-none items-center gap-2 ueberschrift-abschnitt">
		<span class="text-sm text-leise transition-transform group-open:rotate-90">▸</span>
		Erledigte To-dos <span class="text-sm font-normal text-leise">({erledigt.length})</span>
	</summary>
	<ul class="mt-4">
		{#each erledigt as t (t.id)}{@render zeile(t)}{:else}<li class="text-sm text-leise">
				Noch nichts erledigt.
			</li>{/each}
	</ul>
</details>
