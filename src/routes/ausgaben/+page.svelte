<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitQuery } from '#lib/domain/query.js';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import SpaltenStil from '#lib/components/SpaltenStil.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatEuro, formatProzent } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import { SvelteSet } from 'svelte/reactivity';
	import AuswahlAlle from '#lib/components/AuswahlAlle.svelte';
	import AuswahlZeile from '#lib/components/AuswahlZeile.svelte';
	import KachelKopf from '#lib/components/KachelKopf.svelte';
	import AuswahlLeiste from '#lib/components/AuswahlLeiste.svelte';
	import Suchfeld from '#lib/components/Suchfeld.svelte';
	import SortKopf from '#lib/components/SortKopf.svelte';
	import { page } from '$app/state';
	import { AUSGABE_SPALTEN, sortiere, sortierungAus } from '#lib/domain/listen.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const auswahl = new SvelteSet<number>();
	const sortiert = $derived.by(() => {
		const { sort, richtung } = sortierungAus(page.url.searchParams);
		return sortiere(data.ausgaben, AUSGABE_SPALTEN, sort, richtung);
	});
	const tabs = [
		['alle', 'Alle'],
		['offen', 'Offen'],
		['bezahlt', 'Bezahlt']
	] as const;
	const link = (status: string) =>
		resolve(`ausgaben${mitQuery(page.url.search, { status: status === 'alle' ? null : status })}`);
</script>

<svelte:head><title>Ausgaben · Rechenschaft</title></svelte:head>

<Kopfzeile titel="Ausgaben">
	{#snippet aktionen()}
		<a
			href={resolve('/ausgaben/neu')}
			class="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 max-sm:px-2.5"
			><Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Ausgabe erfassen</span></a
		>
	{/snippet}
</Kopfzeile>

<main class="space-y-4 p-3 md:p-6">
	<div class="flex flex-wrap items-center gap-4">
		<nav class="flex gap-1 rounded-full bg-white p-1 shadow-sm">
			{#each tabs as [wert, label] (wert)}
				<a
					href={link(wert)}
					class="rounded-full px-4 py-1.5 text-sm {data.filter === wert
						? 'bg-teal-700 text-white'
						: 'text-stone-600 hover:bg-stone-100'}">{label}</a
				>
			{/each}
		</nav>
		<form
			class="flex flex-wrap items-center gap-3"
			data-sveltekit-reset="false"
			data-sveltekit-replacestate
		>
			{#each [...page.url.searchParams.entries()].filter(([k]) => k !== 'jahr') as [k, v] (k)}<input
					type="hidden"
					name={k}
					value={v}
				/>{/each}
			<select
				name="jahr"
				aria-label="Jahr"
				class="rounded-md border-stone-300 text-sm"
				onchange={(e) => e.currentTarget.form?.requestSubmit()}
			>
				<option value="">Alle Jahre</option>
				{#each data.jahre as j (j)}<option value={j} selected={data.jahr === j}>{j}</option>{/each}
			</select>
		</form>
		<span class="text-sm text-stone-500">{data.ausgaben.length} Ausgaben</span>
		<Suchfeld platzhalter="Nr., Empfänger, Beschreibung, Bemerkung" />
	</div>

	<AuswahlLeiste
		{auswahl}
		ergebnis={form && 'sammel' in form ? (form.sammel ?? null) : null}
		aktionen={[
			{ wert: 'bezahlt', label: 'Heute bezahlt', erfolg: 'Ausgaben als bezahlt markiert' },
			{
				wert: 'loeschen',
				label: 'Löschen',
				gefahr: true,
				frage:
					'{n} Ausgaben samt Belegen endgültig löschen? Belege unterliegen der Aufbewahrungspflicht.',
				erfolg: 'Ausgaben gelöscht'
			}
		]}
	/>
	<KachelKopf
		{auswahl}
		ids={sortiert.map((a) => a.id)}
		spalten={[
			['nummer', 'Nr.'],
			['empfaenger', 'Empfänger'],
			['belegdatum', 'Belegdatum'],
			['zahlungsdatum', 'Zahlungsdatum'],
			['brutto', 'Brutto']
		]}
		zusatz="Σ {formatEuro(data.summe)}"
	/>
	<ul class="space-y-2 md:hidden" aria-label="Ausgaben">
		{#each sortiert as a (a.id)}
			<li class="flex items-start gap-3 rounded-lg bg-white p-3 shadow-sm">
				<AuswahlZeile {auswahl} id={a.id} name={a.nummer} />
				<a href={resolve(`ausgaben/${a.id}${data.query}`)} class="min-w-0 flex-1">
					<span class="flex items-start gap-2">
						<span class="min-w-0 flex-1 truncate font-medium"
							>{a.empfaenger || a.beschreibung || '–'}</span
						>
						<span class="font-medium whitespace-nowrap tabular-nums"
							>{formatEuro(a.betragBruttoCent)}</span
						>
					</span>
					{#if a.empfaenger && a.beschreibung}<span class="block truncate text-sm text-stone-600"
							>{a.beschreibung}</span
						>{/if}
					<span
						class="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-stone-500 tabular-nums"
					>
						<span>Nr. {a.nummer}</span>
						<span>{formatDatum(a.belegdatum)}</span>
						{#if a.zahlungsdatum}<span>bezahlt {formatDatum(a.zahlungsdatum)}</span>{:else}<span
								class="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">offen</span
							>{/if}
						{#if a.belege}<span class="ml-auto" title="{a.belege} Beleg(e)">📎 {a.belege}</span
							>{/if}
					</span>
				</a>
			</li>
		{:else}
			<li class="rounded-lg bg-white p-6 text-center text-sm text-stone-500">
				Keine Ausgaben gefunden. <a
					href={resolve('/einstellungen/import')}
					class="text-teal-700 underline">Aus der EÜR-Tabelle importieren</a
				>?
			</li>
		{/each}
	</ul>
	<!-- relative: hält die nur vorgelesenen Beschriftungen im Scrollbereich der Tabelle -->
	<div class="relative hidden overflow-x-auto rounded-lg bg-white shadow-sm md:block">
		<SpaltenStil tabelle="ausgaben" />
		<table class="w-full text-left text-sm" data-tabelle="ausgaben">
			<thead class="border-b border-stone-200 text-stone-500">
				<tr>
					<th class="w-10 px-3 py-3"><AuswahlAlle {auswahl} ids={sortiert.map((a) => a.id)} /></th>
					<SortKopf spalte="nummer" label="Nr." />
					<SortKopf spalte="empfaenger" label="Empfänger / Beschreibung" />
					<SortKopf spalte="belegdatum" label="Belegdatum" />
					<SortKopf spalte="zahlungsdatum" label="Zahlungsdatum" />
					<SortKopf spalte="bemerkung" label="Bemerkung" />
					<SortKopf spalte="ust" label="USt" rechts />
					<SortKopf spalte="brutto" label="Brutto" rechts zusatz="Σ {formatEuro(data.summe)}" />
					<th class="px-2 py-3"><span class="sr-only">Belege</span></th>
				</tr>
			</thead>
			<tbody>
				{#each sortiert as a (a.id)}
					<tr
						class="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50"
						onclick={() => (location.href = `/ausgaben/${a.id}${data.query}`)}
					>
						<td class="w-10 px-3 py-3"><AuswahlZeile {auswahl} id={a.id} name={a.nummer} /></td>
						<td class="px-4 py-3 tabular-nums">{a.nummer}</td>
						<td class="px-4 py-3"
							><a
								href={resolve(`ausgaben/${a.id}${data.query}`)}
								class="font-medium hover:underline">{a.empfaenger || a.beschreibung || '–'}</a
							>{#if a.empfaenger && a.beschreibung}<span class="block text-xs text-stone-500"
									>{a.beschreibung}</span
								>{/if}</td
						>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums">{formatDatum(a.belegdatum)}</td>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums"
							>{#if a.zahlungsdatum}{formatDatum(a.zahlungsdatum)}{:else}<span
									class="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">offen</span
								>{/if}</td
						>
						<td class="px-4 py-3 text-stone-500">{a.bemerkung}</td>
						<td class="px-4 py-3 text-right whitespace-nowrap text-stone-500"
							>{formatProzent(a.steuersatzHundertstel)}</td
						>
						<td class="px-4 py-3 text-right whitespace-nowrap tabular-nums"
							>{formatEuro(a.betragBruttoCent)}</td
						>
						<td class="px-2 py-3 text-stone-400" title="{a.belege} Beleg(e)"
							>{a.belege ? '📎' : ''}</td
						>
					</tr>
				{:else}
					<tr
						><td colspan="9" class="px-4 py-10 text-center text-stone-500"
							>Keine Ausgaben gefunden. <a
								href={resolve('/einstellungen/import')}
								class="text-teal-700 underline">Aus der EÜR-Tabelle importieren</a
							>?</td
						></tr
					>
				{/each}
			</tbody>
		</table>
	</div>
</main>
