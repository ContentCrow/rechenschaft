<script lang="ts">
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { ResolvedPathname } from '$app/types';
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { formatDatum, heuteIso } from '#lib/domain/datum.js';
	import { mitQuery } from '#lib/domain/query.js';
	import { TODO_FARBEN, farbeVon } from '#lib/domain/todoFarben.js';
	import FormatierterText from '#lib/components/FormatierterText.svelte';
	import FarbAuswahl from '#lib/components/FarbAuswahl.svelte';
	import KundenAuswahl from '#lib/components/KundenAuswahl.svelte';
	import Icon from '#lib/components/Icon.svelte';

	type TodoKurz = {
		id: number;
		titel: string;
		status: string;
		faelligAm: string | null;
		farbe: string | null;
		vereinbarungId: number | null;
		notizId: number | null;
		kundeId: number | null;
	};
	type Notiz = {
		id: number;
		kundeId: number | null;
		kundeName: string;
		datum: string;
		text: string;
		quelle: string;
		todos: TodoKurz[];
	};
	let {
		notizen,
		todos = [],
		kundeId = null,
		kunden = [],
		fehler = null,
		titel = 'Notizverlauf',
		alleLink = null
	}: {
		titel?: string;
		/** Link „Alle Notizen“ (z. B. auf der Übersicht, wo nur die neuesten gezeigt werden). */
		alleLink?: ResolvedPathname | null;
		notizen: Notiz[];
		/** To-dos zum Verknüpfen beim Bearbeiten (werden auf den Kunden der Notiz gefiltert). */
		todos?: TodoKurz[];
		/** Fester Kunde (Kundenansicht/Filter); null = Kunde im Formular wählen. */
		kundeId?: number | null;
		kunden?: { id: number; name: string; nummer: string }[];
		fehler?: { notizId: number; text: string } | null;
	} = $props();

	const IMMER_OFFEN = 3;
	let suche = $state('');
	let bearbeiten = $state<number | null>(null);
	const neuesteZuerst = $derived(page.url.searchParams.get('reihenfolge') !== 'alt');
	const sichtbar = $derived(
		suche.trim()
			? notizen.filter((n) =>
					`${n.text} ${n.kundeName} ${n.todos.map((t) => t.titel).join(' ')}`
						.toLowerCase()
						.includes(suche.trim().toLowerCase())
				)
			: notizen
	);
	/** Bleibt auf der aktuellen Seite (Notizen, Kunde oder Übersicht). */
	const reihenfolgeLink = $derived(
		`${page.url.pathname}${mitQuery(page.url.search, { reihenfolge: neuesteZuerst ? 'alt' : null })}`
	);

	// ---------------------------------------------------------------- Einklappen
	/** Rang nach Aktualität (0 = neueste), unabhängig von der angezeigten Sortierung. */
	const rang = $derived(
		new Map(
			[...notizen]
				.sort((a, b) => b.datum.localeCompare(a.datum) || b.id - a.id)
				.map((n, i) => [n.id, i])
		)
	);
	/** Handy: nur die oberste angezeigte Notiz offen; sonst die 3 neuesten. */
	let mobil = $state(false);
	const neuesteId = $derived(
		mobil ? (sichtbar[0]?.id ?? null) : ([...rang].find(([, r]) => r === 0)?.[0] ?? null)
	);
	const manuell = new SvelteMap<number, boolean>();
	const istOffen = (n: Notiz) =>
		n.id === neuesteId ||
		Boolean(suche.trim()) ||
		bearbeiten === n.id ||
		(manuell.get(n.id) ?? (!mobil && (rang.get(n.id) ?? 0) < IMMER_OFFEN));
	const einklappbar = $derived(notizen.filter((n) => n.id !== neuesteId));
	const alleOffen = $derived(einklappbar.every((n) => istOffen(n)));
	function alleUmschalten() {
		const ziel = !alleOffen;
		for (const n of einklappbar) manuell.set(n.id, ziel);
	}
	onMount(() => {
		mobil = matchMedia('(max-width: 767px)').matches;
		// Sprung auf eine bestimmte Notiz (#notiz-12) → aufklappen
		const m = /^#notiz-(\d+)$/.exec(location.hash);
		if (m) {
			manuell.set(Number(m[1]), true);
			requestAnimationFrame(() => document.getElementById(`notiz-${m[1]}`)?.scrollIntoView());
		}
	});

	// ---------------------------------------------------------------- Formular
	type NeuesTodo = { titel: string; faellig: string; farbe: string | null };
	let datum = $state(heuteIso());
	let text = $state('');
	let gewaehlterKunde = $state<number | null>(null);
	let neueTodos = $state<NeuesTodo[]>([]);
	let bearbeitTodos = $state<NeuesTodo[]>([]);

	const kandidaten = (n: Notiz) =>
		todos.filter((t) => t.kundeId === n.kundeId && (t.status !== 'erledigt' || t.notizId === n.id));

	const neu =
		() =>
		async ({
			update,
			result
		}: {
			update: (o?: { reset?: boolean }) => Promise<void>;
			result: { type: string };
		}) => {
			await update({ reset: false });
			if (result.type === 'success') {
				text = '';
				datum = heuteIso();
				neueTodos = [];
			}
		};
	const gespeichert =
		() =>
		async ({
			update,
			result
		}: {
			update: (o?: { reset?: boolean }) => Promise<void>;
			result: { type: string };
		}) => {
			await update({ reset: false });
			if (result.type === 'success') {
				bearbeiten = null;
				bearbeitTodos = [];
			}
		};
	const feld = 'w-full rounded-md border-stone-300 text-sm';
	const label = 'mb-1 block text-sm font-medium text-stone-700';
</script>

{#snippet todoZeilen(liste: NeuesTodo[])}
	{#each liste as t, i (i)}
		<div class="flex flex-wrap items-center gap-2">
			<input
				name="todoTitel"
				bind:value={t.titel}
				placeholder="To-do"
				aria-label="Neues To-do {i + 1}"
				class="{feld} h-9 min-w-0 flex-1 basis-48"
			/>
			<input
				type="date"
				name="todoFaellig"
				bind:value={t.faellig}
				aria-label="Fällig am"
				class="h-9 rounded-md border-stone-300 text-sm"
			/>
			<FarbAuswahl name="todoFarbe" bind:wert={t.farbe} />
			<button
				type="button"
				class="px-1 text-stone-400 hover:text-red-700"
				aria-label="To-do entfernen"
				onclick={() => liste.splice(i, 1)}>✕</button
			>
		</div>
	{/each}
	<button
		type="button"
		class="self-start text-sm text-teal-700 hover:underline"
		onclick={() => liste.push({ titel: '', faellig: '', farbe: null })}>+ To-do</button
	>
{/snippet}

{#snippet todoPunkt(t: TodoKurz)}
	{@const f = farbeVon(t)}
	<li class="flex items-center gap-2 text-sm">
		<form method="POST" action={aktion('todoVerschieben')} use:enhance>
			<input type="hidden" name="id" value={t.id} />
			<input type="hidden" name="status" value={t.status === 'erledigt' ? 'offen' : 'erledigt'} />
			<button
				class="flex size-4 items-center justify-center rounded border text-[10px] {t.status ===
				'erledigt'
					? 'border-teal-700 bg-teal-700 text-white'
					: 'border-stone-400 hover:border-teal-700'}"
				aria-label={t.status === 'erledigt' ? `${t.titel} wieder öffnen` : `${t.titel} erledigt`}
				>{t.status === 'erledigt' ? '✓' : ''}</button
			>
		</form>
		{#if f}<span class="size-2 rounded-full {TODO_FARBEN[f].punkt}" title={TODO_FARBEN[f].titel}
			></span>{/if}
		<span class={t.status === 'erledigt' ? 'text-stone-400 line-through' : ''}>{t.titel}</span>
		{#if t.status === 'in_arbeit'}<span
				class="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">in Arbeit</span
			>{/if}
		{#if t.faelligAm}<span class="text-xs text-stone-500 tabular-nums"
				>fällig {formatDatum(t.faelligAm)}</span
			>{/if}
	</li>
{/snippet}

<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
	<div class="flex items-baseline justify-between gap-3">
		<h2 class="ueberschrift-abschnitt">{titel}</h2>
		{#if alleLink}<a href={alleLink} class="text-sm text-teal-700 hover:underline">Alle Notizen</a
			>{/if}
	</div>
	<form
		method="POST"
		action={aktion('notizSpeichern')}
		use:enhance={neu}
		class="mt-4 grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]"
	>
		{#if kundeId === null}
			<div>
				<span class={label}>Kunde</span>
				<KundenAuswahl
					{kunden}
					bind:wert={gewaehlterKunde}
					name="kundeId"
					leerText="Kunde wählen …"
				/>
			</div>
		{:else}
			<input type="hidden" name="kundeId" value={kundeId} />
		{/if}
		<label class="{label} {kundeId === null ? '' : 'w-40'}"
			>Datum<input
				type="date"
				name="datum"
				bind:value={datum}
				required
				class="{feld} mt-1 h-10"
			/></label
		>
		<label class="{label} sm:col-span-2"
			>Notiz <InfoTipp
				text="**fett**, *kursiv*, Zeile mit - oder 1. = Liste. Links (https://…, www.…, E-Mail, [Text](https://…)) werden klickbar."
			/><textarea
				name="text"
				bind:value={text}
				rows="3"
				required
				aria-label="Notiz"
				placeholder="Telefonat, Treffen, Vereinbarung …"
				class="{feld} mt-1"></textarea></label
		>
		<div class="flex flex-col gap-2 sm:col-span-2">
			{#if neueTodos.length}<p class="text-sm font-medium text-stone-700">
					To-dos zu dieser Notiz
				</p>{/if}
			{@render todoZeilen(neueTodos)}
			{#if fehler && fehler.notizId === 0}<p class="text-sm text-red-700">{fehler.text}</p>{/if}
			<button
				class="h-10 self-end rounded-full bg-teal-700 px-5 text-sm font-medium text-white hover:bg-teal-800"
				>Notiz hinzufügen</button
			>
		</div>
	</form>

	<div class="mt-6 flex flex-wrap items-center gap-3 text-sm">
		<input
			type="search"
			bind:value={suche}
			aria-label="Notizen durchsuchen"
			placeholder="Notizen durchsuchen"
			class="h-9 w-full rounded-md border-stone-300 text-sm sm:w-64"
		/>
		<!-- eslint-disable svelte/no-navigation-without-resolve -- aktuelle Seite, page.url.pathname enthält den Basispfad schon -->
		<a
			href={reihenfolgeLink}
			data-sveltekit-replacestate
			data-sveltekit-reset="false"
			class="text-teal-700 hover:underline"
			>{neuesteZuerst ? '↓ Neueste zuerst' : '↑ Älteste zuerst'}</a
		>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
		<span class="text-stone-500">{sichtbar.length} von {notizen.length}</span>
		{#if einklappbar.length && !suche.trim()}
			<button
				type="button"
				class="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-stone-600 hover:bg-stone-100"
				onclick={alleUmschalten}
				title={alleOffen ? 'Ältere Notizen zuklappen' : 'Alle Notizen aufklappen'}
				aria-label={alleOffen ? 'Ältere Notizen zuklappen' : 'Alle Notizen aufklappen'}
			>
				<Icon name={alleOffen ? 'zuklappen' : 'aufklappen'} klasse="size-4" />
				<span class="text-xs">{alleOffen ? 'Alle zuklappen' : 'Alle aufklappen'}</span>
			</button>
		{/if}
	</div>

	<ol class="mt-4 space-y-0 border-l-2 border-teal-100 pl-5">
		{#each sichtbar as n (n.id)}
			{@const offen = istOffen(n)}
			<li class="relative pb-5" id="notiz-{n.id}">
				<span
					class="absolute top-1.5 -left-[27px] size-3 rounded-full border-2 border-white {offen
						? 'bg-teal-600'
						: 'bg-teal-200'}"
				></span>
				{#if bearbeiten === n.id}
					<form
						method="POST"
						action={aktion('notizSpeichern')}
						use:enhance={gespeichert}
						class="grid items-start gap-2 sm:grid-cols-[10rem_1fr]"
					>
						<input type="hidden" name="id" value={n.id} />
						<input type="hidden" name="kundeId" value={n.kundeId} />
						<input
							type="date"
							name="datum"
							value={n.datum}
							required
							aria-label="Datum"
							class="h-10 rounded-md border-stone-300 text-sm"
						/>
						<textarea name="text" rows="5" required aria-label="Notiz" class={feld}
							>{n.text}</textarea
						>
						<div class="flex flex-col gap-2 sm:col-start-2">
							{#if kandidaten(n).length}
								<input type="hidden" name="verknuepfungGesendet" value="1" />
								<fieldset class="rounded-md border border-stone-200 p-3">
									<legend class="px-1 text-sm font-medium text-stone-700">Verknüpfte To-dos</legend>
									{#each kandidaten(n) as t (t.id)}
										<label class="flex items-center gap-2 py-0.5 text-sm">
											<input
												type="checkbox"
												name="verknuepft"
												value={t.id}
												checked={t.notizId === n.id}
												class="rounded border-stone-300"
											/>
											<span class={t.status === 'erledigt' ? 'text-stone-400 line-through' : ''}
												>{t.titel}</span
											>
											{#if t.notizId && t.notizId !== n.id}<span class="text-xs text-stone-400"
													>(an anderer Notiz)</span
												>{/if}
										</label>
									{/each}
								</fieldset>
							{/if}
							{@render todoZeilen(bearbeitTodos)}
							{#if fehler && fehler.notizId === n.id}<p class="text-sm text-red-700">
									{fehler.text}
								</p>{/if}
							<div class="flex gap-2">
								<button class="rounded-full bg-teal-700 px-4 py-1.5 text-sm text-white"
									>Speichern</button
								>
								<button
									type="button"
									class="text-sm text-stone-600"
									onclick={() => {
										bearbeiten = null;
										bearbeitTodos = [];
									}}>Abbrechen</button
								>
							</div>
						</div>
					</form>
				{:else}
					<div class="flex items-baseline gap-3">
						{#if n.id === neuesteId}
							<span class="text-sm font-semibold tabular-nums">{formatDatum(n.datum)}</span>
						{:else}
							<button
								type="button"
								class="flex items-baseline gap-1 text-sm font-semibold tabular-nums hover:text-teal-800"
								aria-expanded={offen}
								onclick={() => manuell.set(n.id, !offen)}
								><span class="inline-block w-3 text-xs text-stone-400">{offen ? '▾' : '▸'}</span
								>{formatDatum(n.datum)}</button
							>
						{/if}
						{#if kundeId === null && n.kundeId}<a
								href={resolve(`notizen?kunde=${n.kundeId}`)}
								class="truncate text-sm text-teal-700 hover:underline">{n.kundeName}</a
							>{/if}
						{#if n.quelle === 'import'}<span class="text-xs text-stone-400">importiert</span>{/if}
						{#if !offen}
							<span class="min-w-0 flex-1 truncate text-sm text-stone-500"
								>{n.text.split('\n')[0]}</span
							>
							{#if n.todos.length}<span class="text-xs whitespace-nowrap text-stone-400"
									>☑ {n.todos.filter((t) => t.status === 'erledigt').length}/{n.todos.length}</span
								>{/if}
						{:else}
							<span class="ml-auto flex gap-3 text-xs">
								<button
									type="button"
									class="text-teal-700 hover:underline"
									onclick={() => {
										bearbeitTodos = [];
										bearbeiten = n.id;
									}}>Bearbeiten</button
								>
								<form
									method="POST"
									action={aktion('notizLoeschen')}
									use:enhance={mitBestaetigung(
										n.todos.length
											? 'Notiz löschen? Verknüpfte To-dos bleiben erhalten.'
											: 'Notiz löschen?'
									)}
								>
									<input type="hidden" name="id" value={n.id} /><button
										class="text-red-700 hover:underline">Löschen</button
									>
								</form>
							</span>
						{/if}
					</div>
					{#if offen}
						<FormatierterText text={n.text} klasse="mt-1 text-sm" />
						{#if n.todos.length}
							<ul class="mt-2 space-y-1 rounded-md bg-stone-50 p-2">
								{#each n.todos as t (t.id)}{@render todoPunkt(t)}{/each}
							</ul>
						{/if}
					{/if}
				{/if}
			</li>
		{:else}
			<li class="text-sm text-stone-500">
				{notizen.length ? 'Keine Treffer.' : 'Noch keine Notizen.'}
			</li>
		{/each}
	</ol>
</section>
