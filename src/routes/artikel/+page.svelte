<script lang="ts">
	import { resolve } from '$app/paths';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import SpaltenStil from '#lib/components/SpaltenStil.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { bruttoAusNettoCent, formatEuro } from '#lib/domain/geld.js';
	import { SvelteSet } from 'svelte/reactivity';
	import AuswahlAlle from '#lib/components/AuswahlAlle.svelte';
	import AuswahlZeile from '#lib/components/AuswahlZeile.svelte';
	import KachelKopf from '#lib/components/KachelKopf.svelte';
	import AuswahlLeiste from '#lib/components/AuswahlLeiste.svelte';
	import Suchfeld from '#lib/components/Suchfeld.svelte';
	import SortKopf from '#lib/components/SortKopf.svelte';
	import UrlSchalter from '#lib/components/UrlSchalter.svelte';
	import { page } from '$app/state';
	import { ARTIKEL_SPALTEN, sortiere, sortierungAus } from '#lib/domain/listen.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const auswahl = new SvelteSet<number>();
	const sortiert = $derived.by(() => {
		const { sort, richtung } = sortierungAus(page.url.searchParams);
		return sortiere(data.artikel, ARTIKEL_SPALTEN, sort, richtung);
	});
</script>

<svelte:head><title>Artikel · Rechenschaft</title></svelte:head>

<Kopfzeile titel="Artikel">
	{#snippet aktionen()}
		<a
			href={resolve('/artikel/neu')}
			class="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 max-sm:px-2.5"
		>
			<Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Artikel anlegen</span>
		</a>
	{/snippet}
</Kopfzeile>

<main class="space-y-4 p-3 md:p-6">
	<div class="flex flex-wrap items-center gap-4">
		<UrlSchalter name="archiv" label="Archivierte anzeigen" />

		<Suchfeld platzhalter="Nr., Bezeichnung, Beschreibung" />
	</div>

	<AuswahlLeiste
		{auswahl}
		ergebnis={form && 'sammel' in form ? (form.sammel ?? null) : null}
		aktionen={[
			data.archiviert
				? {
						wert: 'wiederherstellen',
						label: 'Wiederherstellen',
						erfolg: 'Artikel wiederhergestellt'
					}
				: { wert: 'archivieren', label: 'Archivieren', erfolg: 'Artikel archiviert' },
			{
				wert: 'loeschen',
				label: 'Löschen',
				gefahr: true,
				frage:
					'{n} Artikel endgültig löschen? Artikel, die in Rechnungen vorkommen, werden übersprungen (nur archivierbar).',
				erfolg: 'Artikel gelöscht'
			}
		]}
	/>
	<KachelKopf
		{auswahl}
		ids={sortiert.map((a) => a.id)}
		spalten={[
			['nummer', 'Nr.'],
			['bezeichnung', 'Bezeichnung'],
			['preis', 'Preis']
		]}
	/>
	<ul class="space-y-2 md:hidden" aria-label="Artikel">
		{#each sortiert as a (a.id)}
			<li class="flex items-start gap-3 rounded-lg bg-white p-3 shadow-sm">
				<AuswahlZeile {auswahl} id={a.id} name={a.bezeichnung} />
				<a href={resolve(`artikel/${a.id}${data.query}`)} class="min-w-0 flex-1">
					<span class="flex items-start gap-2">
						<span class="min-w-0 flex-1 font-medium">{a.bezeichnung}</span>
						<span class="font-medium whitespace-nowrap tabular-nums"
							>{formatEuro(
								data.kleinunternehmer
									? a.preisNettoCent
									: bruttoAusNettoCent(a.preisNettoCent, a.steuersatzHundertstel)
							)}</span
						>
					</span>
					<span class="mt-0.5 block text-xs text-stone-500 tabular-nums"
						>Nr. {a.nummer}{a.einheit ? ` · je ${a.einheit}` : ''}{data.kleinunternehmer
							? ''
							: ` · netto ${formatEuro(a.preisNettoCent)}`}</span
					>
				</a>
			</li>
		{:else}
			<li class="rounded-lg bg-white p-6 text-center text-sm text-stone-500">
				Noch keine Artikel.
			</li>
		{/each}
	</ul>
	<div class="relative hidden overflow-x-auto rounded-lg bg-white shadow-sm md:block">
		<SpaltenStil tabelle="artikel" />
		<table class="w-full text-left text-sm" data-tabelle="artikel">
			<thead class="border-b border-stone-200 text-stone-500">
				<tr>
					<th class="w-10 px-3 py-3"><AuswahlAlle {auswahl} ids={sortiert.map((a) => a.id)} /></th>
					<SortKopf spalte="nummer" label="Nr." />
					<SortKopf spalte="bezeichnung" label="Bezeichnung" />
					<SortKopf spalte="einheit" label="Einheit" />
					<SortKopf spalte="preis" label={data.kleinunternehmer ? 'Preis' : 'Netto'} rechts />
					{#if !data.kleinunternehmer}<th class="px-4 py-3 text-right font-medium whitespace-nowrap"
							>Brutto</th
						>{/if}
				</tr>
			</thead>
			<tbody>
				{#each sortiert as a (a.id)}
					<tr
						class="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50"
						onclick={() => (location.href = `/artikel/${a.id}${data.query}`)}
					>
						<td class="w-10 px-3 py-3"><AuswahlZeile {auswahl} id={a.id} name={a.bezeichnung} /></td
						>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums">{a.nummer}</td>
						<td class="px-4 py-3"
							><a href={resolve(`artikel/${a.id}${data.query}`)} class="font-medium hover:underline"
								>{a.bezeichnung}</a
							></td
						>
						<td class="px-4 py-3">{a.einheit}</td>
						<td class="px-4 py-3 text-right whitespace-nowrap tabular-nums"
							>{formatEuro(a.preisNettoCent)}</td
						>
						{#if !data.kleinunternehmer}<td
								class="px-4 py-3 text-right whitespace-nowrap tabular-nums"
								>{formatEuro(bruttoAusNettoCent(a.preisNettoCent, a.steuersatzHundertstel))}</td
							>{/if}
					</tr>
				{:else}
					<tr
						><td colspan="6" class="px-4 py-10 text-center text-stone-500">Noch keine Artikel.</td
						></tr
					>
				{/each}
			</tbody>
		</table>
	</div>
</main>
