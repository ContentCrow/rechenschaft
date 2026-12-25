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
	const aus = $derived(page.data.ausgeblendeteSpalten?.finanzierungen ?? []);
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
		<a href={resolve('/finanzierungen/neu')} class="knopf-primaer"
			><Icon name="plus" klasse="size-4" /><span>Finanzierung erfassen</span></a
		>
	{/snippet}
</Kopfzeile>
<BereichReiter
	reiter={[
		{ href: '/finanzierungen', label: 'Finanzierungen', modul: 'finanzierungen' },
		{ href: '/anlagen', label: 'Anlagen & Abschreibungen', modul: 'anlagen' }
	]}
/>
<main class="space-y-3 p-3 md:px-6 md:py-4">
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
			<li class="flex items-start gap-3 blatt p-3">
				<AuswahlZeile {auswahl} id={f.id} name={f.datum} />
				<a href={resolve(`finanzierungen/${f.id}${page.url.search}`)} class="min-w-0 flex-1">
					<span class="flex items-start gap-2">
						<span class="min-w-0 flex-1 font-medium">{FINANZIERUNGSARTEN[f.art].titel}</span>
						<span class="font-medium whitespace-nowrap tabular-nums">{formatEuro(b)}</span>
					</span>
					<span class="mt-0.5 block truncate text-klein text-leise"
						>{formatDatum(f.datum)}{f.beschreibung ? ` · ${f.beschreibung}` : ''}{f.belege
							? ' · 📎'
							: ''}</span
					>
				</a>
			</li>
		{:else}
			<li class="blatt p-6 text-center text-sm text-leise">
				Noch nichts erfasst. <a
					href={resolve('/einstellungen/import')}
					class="text-teal-700 underline">Aus der EÜR-Tabelle importieren</a
				>?
			</li>
		{/each}
	</ul>
	<div class="relative hidden max-h-[70dvh] scroll-py-12 overflow-auto blatt md:block">
		<SpaltenStil tabelle="finanzierungen" />
		<table class="kontotabelle" data-tabelle="finanzierungen">
			<thead class="sticky top-0 z-10">
				<tr>
					<th class="w-10"><AuswahlAlle {auswahl} ids={sortiert.map((f) => f.id)} /></th>
					<SortKopf spalte="datum" label="Datum" />
					<SortKopf spalte="art" label="Art" />
					<SortKopf spalte="beschreibung" label="Beschreibung" />
					<SortKopf spalte="betrag" label="Betrag" rechts />
					<th><span class="sr-only">Belege</span></th>
				</tr>
			</thead>
			<tbody>
				{#each sortiert as f (f.id)}
					{@const b = vorzeichenBetrag(f.art, f.betragCent)}
					<tr
						class="cursor-pointer focus-within:bg-teal-50 hover:bg-flaeche-2"
						onclick={() => (location.href = `/finanzierungen/${f.id}${page.url.search}`)}
					>
						<td class="w-10"><AuswahlZeile {auswahl} id={f.id} name={f.datum} /></td>
						<td class="whitespace-nowrap"
							><a href={resolve(`finanzierungen/${f.id}${page.url.search}`)} class="hover:underline"
								>{formatDatum(f.datum)}</a
							></td
						>
						<td>{FINANZIERUNGSARTEN[f.art].titel}</td>
						<td class="text-leise">{f.beschreibung}</td>
						<td class="text-right whitespace-nowrap">{formatEuro(b)}</td>
						<td class="text-leise">{f.belege ? '📎' : ''}</td>
					</tr>
				{:else}
					<tr
						><td colspan="6" class="px-4 py-10 text-center text-leise"
							>Noch nichts erfasst. <a
								href={resolve('/einstellungen/import')}
								class="text-teal-700 underline">Aus der EÜR-Tabelle importieren</a
							>?</td
						></tr
					>
				{/each}
			</tbody>
			{#if sortiert.length && !aus.includes('betrag')}<tfoot class="sticky bottom-0 bg-flaeche"
					><tr
						><td></td><td class="whitespace-nowrap">Saldo</td><td></td><td></td><td
							class="text-right whitespace-nowrap"
							><span class="endsumme">{formatEuro(summe)}</span></td
						><td></td></tr
					></tfoot
				>{/if}
		</table>
	</div>
</main>
