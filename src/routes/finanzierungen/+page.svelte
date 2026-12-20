<script lang="ts">
	import { resolve } from '$app/paths';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import SpaltenStil from '#lib/components/SpaltenStil.svelte';
	import BereichReiter from '#lib/components/BereichReiter.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatEuro } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import { FINANZIERUNGSARTEN, vorzeichenBetrag } from '#lib/domain/euer.js';
	import { SvelteSet } from 'svelte/reactivity';
	import AuswahlAlle from '#lib/components/AuswahlAlle.svelte';
	import AuswahlZeile from '#lib/components/AuswahlZeile.svelte';
	import KachelKopf from '#lib/components/KachelKopf.svelte';
	import AuswahlLeiste from '#lib/components/AuswahlLeiste.svelte';
	import Suchfeld from '#lib/components/Suchfeld.svelte';
	import SortKopf from '#lib/components/SortKopf.svelte';
	import { page } from '$app/state';
	import UrlAuswahl from '#lib/components/UrlAuswahl.svelte';
	import { FINANZIERUNG_SPALTEN, sortiere, sortierungAus } from '#lib/domain/listen.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const auswahl = new SvelteSet<number>();
	const sortiert = $derived.by(() => {
		const { sort, richtung } = sortierungAus(page.url.searchParams);
		return sortiere(data.liste, FINANZIERUNG_SPALTEN, sort, richtung);
	});
	const summe = $derived(data.liste.reduce((s, f) => s + vorzeichenBetrag(f.art, f.betragCent), 0));
</script>

<svelte:head><title>Finanzierungen · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Finanzierungen">
	{#snippet aktionen()}
		<a
			href={resolve('/finanzierungen/neu')}
			class="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 max-sm:px-2.5"
			><Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Erfassen</span></a
		>
	{/snippet}
</Kopfzeile>
<BereichReiter
	reiter={[
		{ href: '/finanzierungen', label: 'Finanzierungen', modul: 'finanzierungen' },
		{ href: '/anlagen', label: 'Anlagen & Abschreibungen', modul: 'anlagen' }
	]}
/>
<main class="space-y-4 p-3 md:p-6">
	<div class="flex flex-wrap items-center gap-4">
		<UrlAuswahl name="jahr" optionen={data.jahre} leer="Alle Jahre" label="Jahr" />
		<InfoTipp
			text="Privateinlagen/-entnahmen, Darlehen und Tilgungen – für die Cash-Flow-Rechnung."
		/>
		<Suchfeld platzhalter="Datum, Art, Beschreibung, Betrag" />
	</div>
	<AuswahlLeiste
		{auswahl}
		ergebnis={form && 'sammel' in form ? (form.sammel ?? null) : null}
		aktionen={[
			{
				wert: 'loeschen',
				label: 'Löschen',
				gefahr: true,
				frage: '{n} Einträge samt Belegen endgültig löschen?',
				erfolg: 'Einträge gelöscht'
			}
		]}
	/>
	<KachelKopf
		{auswahl}
		ids={sortiert.map((f) => f.id)}
		spalten={[
			['datum', 'Datum'],
			['art', 'Art'],
			['betrag', 'Betrag']
		]}
		zusatz="Saldo {formatEuro(summe)}"
	/>
	<ul class="space-y-2 md:hidden" aria-label="Finanzierungen">
		{#each sortiert as f (f.id)}
			{@const b = vorzeichenBetrag(f.art, f.betragCent)}
			<li class="flex items-start gap-3 rounded-lg bg-white p-3 shadow-sm">
				<AuswahlZeile {auswahl} id={f.id} name={f.datum} />
				<a href={resolve(`finanzierungen/${f.id}${page.url.search}`)} class="min-w-0 flex-1">
					<span class="flex items-start gap-2">
						<span class="min-w-0 flex-1 font-medium">{FINANZIERUNGSARTEN[f.art].titel}</span>
						<span
							class="font-medium whitespace-nowrap tabular-nums {b < 0
								? 'text-red-700'
								: 'text-teal-800'}">{formatEuro(b)}</span
						>
					</span>
					<span class="mt-0.5 block truncate text-xs text-stone-500"
						>{formatDatum(f.datum)}{f.beschreibung ? ` · ${f.beschreibung}` : ''}{f.belege
							? ' · 📎'
							: ''}</span
					>
				</a>
			</li>
		{:else}
			<li class="rounded-lg bg-white p-6 text-center text-sm text-stone-500">
				Noch nichts erfasst. <a
					href={resolve('/einstellungen/import')}
					class="text-teal-700 underline">Aus der EÜR-Tabelle importieren</a
				>?
			</li>
		{/each}
	</ul>
	<div class="relative hidden overflow-x-auto rounded-lg bg-white shadow-sm md:block">
		<SpaltenStil tabelle="finanzierungen" />
		<table class="w-full text-left text-sm" data-tabelle="finanzierungen">
			<thead class="border-b border-stone-200 text-stone-500">
				<tr>
					<th class="w-10 px-3 py-3"><AuswahlAlle {auswahl} ids={sortiert.map((f) => f.id)} /></th>
					<SortKopf spalte="datum" label="Datum" />
					<SortKopf spalte="art" label="Art" />
					<SortKopf spalte="beschreibung" label="Beschreibung" />
					<SortKopf spalte="betrag" label="Betrag" rechts zusatz="Saldo {formatEuro(summe)}" />
					<th class="px-2 py-3"><span class="sr-only">Belege</span></th>
				</tr>
			</thead>
			<tbody>
				{#each sortiert as f (f.id)}
					{@const b = vorzeichenBetrag(f.art, f.betragCent)}
					<tr
						class="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50"
						onclick={() => (location.href = `/finanzierungen/${f.id}${page.url.search}`)}
					>
						<td class="w-10 px-3 py-3"><AuswahlZeile {auswahl} id={f.id} name={f.datum} /></td>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums"
							><a href={resolve(`finanzierungen/${f.id}${page.url.search}`)} class="hover:underline"
								>{formatDatum(f.datum)}</a
							></td
						>
						<td class="px-4 py-3">{FINANZIERUNGSARTEN[f.art].titel}</td>
						<td class="px-4 py-3 text-stone-500">{f.beschreibung}</td>
						<td class="px-4 py-3 text-right tabular-nums {b < 0 ? 'text-red-700' : 'text-teal-800'}"
							>{formatEuro(b)}</td
						>
						<td class="px-2 py-3 text-stone-400">{f.belege ? '📎' : ''}</td>
					</tr>
				{:else}
					<tr
						><td colspan="6" class="px-4 py-10 text-center text-stone-500"
							>Noch nichts erfasst. <a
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
