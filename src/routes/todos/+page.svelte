<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitQuery } from '#lib/domain/query.js';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { untrack } from 'svelte';
	import { applyAction, deserialize, enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import KundenAuswahl from '#lib/components/KundenAuswahl.svelte';
	import FarbAuswahl from '#lib/components/FarbAuswahl.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import KontingentAnzeige from '#lib/components/KontingentAnzeige.svelte';
	import { formatDatum, heuteIso } from '#lib/domain/datum.js';
	import { TODO_FARBEN, farbeVon } from '#lib/domain/todoFarben.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const SPALTEN = [
		['offen', 'Offen'],
		['in_arbeit', 'In Arbeit'],
		['erledigt', 'Erledigt (30 Tage)']
	] as const;
	type Status = (typeof SPALTEN)[number][0];
	type Todo = (typeof data.todos)[number];
	const heute = heuteIso();
	const jeSpalte = $derived(
		Object.fromEntries(
			SPALTEN.map(([s]) => [s, data.todos.filter((t) => t.status === s)])
		) as Record<Status, Todo[]>
	);

	let gezogen = $state<number | null>(null);
	let ueber = $state<Status | null>(null);
	let bearbeiten = $state<number | null>(null);
	let fehler = $state<string | null>(null);
	// Vorbelegung mit dem gefilterten Kunden (nur beim Laden der Seite)
	let neuKunde = $state<number | null>(untrack(() => data.kundeId));
	let neuFarbe = $state<string | null>(null);

	/**
	 * Status/Position direkt an die Formularaktion senden. (Vorher über ein verstecktes Formular,
	 * dessen Felder nach dem automatischen Zurücksetzen leer waren → 400/500 beim nächsten Mal.)
	 */
	async function verschiebe(id: number, status: Status, index?: number) {
		const body = new FormData();
		body.set('id', String(id));
		body.set('status', status);
		if (index !== undefined) body.set('index', String(index));
		const antwort = await fetch(aktion('todoVerschieben'), {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		const ergebnis = deserialize(await antwort.text());
		if (ergebnis.type === 'failure') {
			fehler = String(
				(ergebnis.data as { fehler?: string })?.fehler ?? 'Verschieben fehlgeschlagen.'
			);
		} else if (ergebnis.type === 'error') {
			await applyAction(ergebnis);
			return;
		} else fehler = null;
		await invalidateAll();
	}
	function ablegen(e: DragEvent, status: Status) {
		e.preventDefault();
		ueber = null;
		if (gezogen === null) return;
		const karten = [
			...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-karte]')
		].filter((k) => Number(k.dataset.karte) !== gezogen);
		const index = karten.findIndex(
			(k) => e.clientY < k.getBoundingClientRect().top + k.offsetHeight / 2
		);
		verschiebe(gezogen, status, index < 0 ? karten.length : index);
		gezogen = null;
	}
	const links: Record<Status, Status | null> = {
		offen: null,
		in_arbeit: 'offen',
		erledigt: 'in_arbeit'
	};
	const rechts: Record<Status, Status | null> = {
		offen: 'in_arbeit',
		in_arbeit: 'erledigt',
		erledigt: null
	};
	const STATUS_TEXT: Record<Status, string> = {
		offen: 'offen',
		in_arbeit: 'in Arbeit',
		erledigt: 'erledigt'
	};

	const mitParam = (k: string, v: string | null) =>
		resolve(`todos${mitQuery(page.url.search, { [k]: v })}`);
	const filtern = (id: number | null) =>
		goto(mitParam('kunde', id ? String(id) : null), { replace: true, reset: false });

	// ---------------------------------------------------------------- Verlauf
	let suche = $state('');
	const zeitpunkt = (t: Todo) =>
		(t.status === 'erledigt' && t.erledigtAm ? t.erledigtAm : t.erstelltAm).getTime();
	const verlauf = $derived.by(() => {
		const s = suche.trim().toLowerCase();
		const liste = data.todos
			.filter((t) => !s || `${t.titel} ${t.beschreibung} ${t.kundeName}`.toLowerCase().includes(s))
			.sort((a, b) => zeitpunkt(b) - zeitpunkt(a));
		const monate: { monat: string; todos: Todo[] }[] = [];
		for (const t of liste) {
			const monat = new Date(zeitpunkt(t)).toLocaleDateString('de-DE', {
				month: 'long',
				year: 'numeric'
			});
			if (monate.at(-1)?.monat !== monat) monate.push({ monat, todos: [] });
			monate.at(-1)!.todos.push(t);
		}
		return monate;
	});
	const tagVon = (d: Date) => formatDatum(d.toISOString().slice(0, 10));

	const notizLink = (t: Todo) =>
		t.kundeId ? resolve(`notizen?kunde=${t.kundeId}#notiz-${t.notizId}`) : resolve('/notizen');
	const feld = 'h-10 rounded-md border-stone-300 text-sm';
</script>

<svelte:head><title>To-dos · Rechenschaft</title></svelte:head>
<Kopfzeile titel="To-dos" />

{#snippet details(t: Todo, status: Status)}
	<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
		{#if t.kundeName && t.kundeId}<a
				href={resolve(`kunden/${t.kundeId}?tab=todos`)}
				class="text-teal-700 hover:underline">{t.kundeName}</a
			>{/if}
		{#if t.kundeId && data.kontingente[t.kundeId] && status !== 'erledigt'}<KontingentAnzeige
				stand={data.kontingente[t.kundeId]}
				kompakt
			/>{/if}
		{#if t.faelligAm}<span
				class="tabular-nums {status !== 'erledigt' && t.faelligAm < heute
					? 'font-semibold text-red-700'
					: 'text-stone-500'}">fällig {formatDatum(t.faelligAm)}</span
			>{/if}
		{#if t.notizId && t.notizDatum}<a href={notizLink(t)} class="text-teal-700 hover:underline"
				>Notiz vom {formatDatum(t.notizDatum)}</a
			>{/if}
		{#if t.rechnungId}<a
				href={resolve(`rechnungen/${t.rechnungId}`)}
				class="text-teal-700 hover:underline">zur Rechnung</a
			>
		{:else if t.vereinbarungId && t.gewerblich && status !== 'erledigt'}
			<form method="POST" action={aktion('rechnungAusTodo')} use:enhance>
				<input type="hidden" name="id" value={t.id} /><button class="text-teal-700 hover:underline"
					>Rechnung erstellen</button
				>
			</form>
		{/if}
	</div>
{/snippet}

<main class="space-y-4 p-3 md:p-6">
	<form
		method="POST"
		action={aktion('todoSpeichern')}
		use:enhance={() =>
			async ({ update, result }) => {
				await update();
				if (result.type === 'success') neuFarbe = null;
			}}
		class="flex flex-wrap items-center gap-2 rounded-lg bg-white p-4 shadow-sm"
	>
		<input
			name="titel"
			required
			aria-label="Neues To-do"
			placeholder="Neues To-do"
			class="{feld} min-w-0 flex-1 basis-64"
		/>
		<div class="w-full sm:w-56">
			<KundenAuswahl
				kunden={data.kunden}
				bind:wert={neuKunde}
				name="kundeId"
				leerText="ohne Kunde"
			/>
		</div>
		<input type="date" name="faelligAm" class="{feld} min-w-0" aria-label="Fällig am" />
		<!-- zweite Zeile: Farbe und Knopf, damit der Titel Platz hat -->
		<div class="flex w-full flex-wrap items-center justify-between gap-2">
			<FarbAuswahl bind:wert={neuFarbe} />
			<button class="knopf-primaer h-10 px-5">Hinzufügen</button>
		</div>
		{#if form && 'fehler' in form && form.fehler}<Hinweis
				art="fehler"
				text={String(form.fehler)}
			/>{/if}
	</form>

	<div class="flex flex-wrap items-center gap-3 text-sm">
		<div class="w-full sm:w-72">
			{#key data.kundeId}
				<KundenAuswahl
					kunden={data.kunden}
					wert={data.kundeId}
					beschriftung="Nach Kunde filtern"
					beiWahl={filtern}
				/>
			{/key}
		</div>
		<nav class="flex gap-1 rounded-full bg-white p-1 shadow-sm" aria-label="Ansicht">
			{#each [['kanban', 'Kanban', 'kanban'], ['verlauf', 'Verlauf', 'liste']] as [wert, label, icon] (wert)}
				<a
					href={mitParam('ansicht', wert === 'kanban' ? null : wert)}
					data-sveltekit-replacestate
					class="flex items-center gap-1.5 rounded-full px-3 py-1.5 {data.ansicht === wert
						? 'bg-teal-700 text-white'
						: 'text-stone-600 hover:bg-stone-100'}"
					aria-current={data.ansicht === wert ? 'page' : undefined}
					><Icon name={icon} klasse="size-4" />{label}</a
				>
			{/each}
		</nav>
		<InfoTipp
			text="Abrechnungs-To-dos (violett) entstehen automatisch aus den Vereinbarungen. „Erledigt“ im Kanban zeigt die letzten 30 Tage – ältere stehen im Verlauf."
		/>
	</div>
	{#if fehler}<Hinweis art="fehler" text={fehler} />{/if}

	{#if data.ansicht === 'verlauf'}
		<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
			<div class="flex flex-wrap items-center gap-3">
				<h2 class="ueberschrift-abschnitt">
					Verlauf
					<InfoTipp
						text="Alle To-dos inkl. aller erledigten – nach Erledigungs- bzw. Anlagedatum, neueste zuerst."
					/>
				</h2>
				<input
					type="search"
					bind:value={suche}
					placeholder="To-dos durchsuchen"
					class="ml-auto h-9 w-full rounded-md border-stone-300 text-sm sm:w-64"
				/>
			</div>
			{#each verlauf as m (m.monat)}
				<h3 class="mt-5 text-xs font-semibold tracking-wide text-stone-500 uppercase">
					{m.monat}
				</h3>
				<ul class="mt-1 divide-y divide-stone-100">
					{#each m.todos as t (t.id)}
						{@const f = farbeVon(t)}
						<li
							class="flex items-start gap-3 border-l-4 py-2 pl-2 {f
								? TODO_FARBEN[f].karte
								: 'border-l-transparent'}"
						>
							<span class="w-20 shrink-0 pt-0.5 text-xs text-stone-500 tabular-nums"
								>{tagVon(
									t.status === 'erledigt' && t.erledigtAm ? t.erledigtAm : t.erstelltAm
								)}</span
							>
							<div class="min-w-0 flex-1 text-sm">
								<p class={t.status === 'erledigt' ? 'text-stone-500 line-through' : 'font-medium'}>
									{t.titel}
								</p>
								{#if t.beschreibung}<p class="text-xs whitespace-pre-line text-stone-500">
										{t.beschreibung}
									</p>{/if}
								{@render details(t, t.status)}
							</div>
							<span
								class="shrink-0 rounded-full px-2 py-0.5 text-xs {t.status === 'erledigt'
									? 'bg-teal-100 text-teal-800'
									: t.status === 'in_arbeit'
										? 'bg-sky-100 text-sky-800'
										: 'bg-stone-100 text-stone-700'}">{STATUS_TEXT[t.status]}</span
							>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-4 text-sm text-stone-500">Keine To-dos.</p>
			{/each}
		</section>
	{:else}
		<div class="grid gap-4 lg:grid-cols-3">
			{#each SPALTEN as [status, titel] (status)}
				<section
					class="min-h-40 rounded-lg p-3 transition-colors {ueber === status
						? 'bg-teal-100'
						: 'bg-stone-200/60'}"
					aria-label={titel}
					ondragover={(e) => {
						e.preventDefault();
						ueber = status;
					}}
					ondragleave={() => (ueber = null)}
					ondrop={(e) => ablegen(e, status)}
				>
					<h2
						class="mb-3 flex items-center justify-between px-1 text-sm font-semibold tracking-wide text-stone-600 uppercase"
					>
						{titel}<span class="rounded-full bg-white px-2 text-xs">{jeSpalte[status].length}</span>
					</h2>
					<ul class="space-y-2">
						{#each jeSpalte[status] as t (t.id)}
							{@const f = farbeVon(t)}
							<li
								data-karte={t.id}
								draggable={bearbeiten !== t.id}
								ondragstart={() => (gezogen = t.id)}
								ondragend={() => (gezogen = null)}
								class="rounded-md border-l-4 p-3 text-sm shadow-sm {f
									? TODO_FARBEN[f].karte
									: 'border-l-transparent bg-white'} {gezogen === t.id
									? 'opacity-40'
									: ''} {bearbeiten !== t.id ? 'cursor-grab' : ''}"
							>
								{#if bearbeiten === t.id}
									<form
										method="POST"
										action={aktion('todoSpeichern')}
										use:enhance={() =>
											async ({ update, result }) => {
												await update({ reset: false });
												if (result.type === 'success') bearbeiten = null;
											}}
										class="space-y-2"
									>
										<input type="hidden" name="id" value={t.id} />
										<input
											name="titel"
											value={t.titel}
											required
											aria-label="Titel"
											class="w-full rounded-md border-stone-300 text-sm"
										/>
										<textarea
											name="beschreibung"
											rows="3"
											aria-label="Beschreibung"
											class="w-full rounded-md border-stone-300 text-sm">{t.beschreibung}</textarea
										>
										<KundenAuswahl
											kunden={data.kunden}
											wert={t.kundeId}
											name="kundeId"
											leerText="ohne Kunde"
										/>
										<div class="flex flex-wrap items-center gap-2">
											<input
												type="date"
												name="faelligAm"
												value={t.faelligAm ?? ''}
												aria-label="Fällig am"
												class="rounded-md border-stone-300 text-sm"
											/>
											<FarbAuswahl wert={t.farbe} />
										</div>
										<div class="flex gap-3">
											<button class="rounded-full bg-teal-700 px-4 py-1.5 text-white"
												>Speichern</button
											>
											<button
												type="button"
												class="text-stone-600"
												onclick={() => (bearbeiten = null)}>Abbrechen</button
											>
										</div>
									</form>
								{:else}
									<p
										class="font-medium {status === 'erledigt' ? 'text-stone-400 line-through' : ''}"
									>
										{t.titel}
									</p>
									{#if t.beschreibung}<p class="mt-1 text-xs whitespace-pre-line text-stone-500">
											{t.beschreibung}
										</p>{/if}
									{@render details(t, status)}
									<div
										class="mt-2 flex items-center gap-1 border-t border-stone-900/5 pt-2 text-xs text-stone-500"
									>
										{#if links[status]}<button
												type="button"
												class="rounded px-2 py-1 hover:bg-stone-900/5"
												aria-label="Nach links"
												onclick={() => verschiebe(t.id, links[status]!)}>←</button
											>{/if}
										{#if rechts[status]}<button
												type="button"
												class="rounded px-2 py-1 hover:bg-stone-900/5"
												aria-label="Nach rechts"
												onclick={() => verschiebe(t.id, rechts[status]!)}>→</button
											>{/if}
										<button
											type="button"
											class="ml-auto rounded px-2 py-1 hover:bg-stone-900/5"
											onclick={() => (bearbeiten = t.id)}>Bearbeiten</button
										>
										<form
											method="POST"
											action={aktion('todoLoeschen')}
											use:enhance={mitBestaetigung('To-do löschen?')}
										>
											<input type="hidden" name="id" value={t.id} /><button
												class="rounded px-2 py-1 hover:bg-stone-900/5 hover:text-red-700"
												>Löschen</button
											>
										</form>
									</div>
								{/if}
							</li>
						{:else}
							<li
								class="rounded-md border border-dashed border-stone-300 p-4 text-center text-xs text-stone-400"
							>
								hierher ziehen
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>
	{/if}
</main>
