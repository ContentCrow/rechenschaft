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
		<a href={resolve('/artikel/neu')} class="knopf-primaer">
			<Icon name="plus" klasse="size-4" /><span>Artikel anlegen</span>
		</a>
	{/snippet}
</Kopfzeile>

<main class="space-y-3 p-3 md:px-6 md:py-4">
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
			<li class="flex items-start gap-3 blatt p-3">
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
					<span class="mt-0.5 block text-klein text-leise tabular-nums"
						>Nr. {a.nummer}{a.einheit ? ` · je ${a.einheit}` : ''}{data.kleinunternehmer
							? ''
							: ` · netto ${formatEuro(a.preisNettoCent)}`}</span
					>
				</a>
			</li>
		{:else}
			<li class="blatt p-6 text-center text-sm text-leise">Noch keine Artikel.</li>
		{/each}
	</ul>
	<div class="relative hidden max-h-[70dvh] scroll-py-12 overflow-auto blatt md:block">
		<SpaltenStil tabelle="artikel" />
		<table class="kontotabelle" data-tabelle="artikel">
			<thead class="sticky top-0 z-10">
				<tr>
					<th class="w-10"><AuswahlAlle {auswahl} ids={sortiert.map((a) => a.id)} /></th>
					<SortKopf spalte="nummer" label="Nr." />
					<SortKopf spalte="bezeichnung" label="Bezeichnung" />
					<SortKopf spalte="einheit" label="Einheit" />
					<SortKopf spalte="preis" label={data.kleinunternehmer ? 'Preis' : 'Netto'} rechts />
					{#if !data.kleinunternehmer}<th class="text-right whitespace-nowrap">Brutto</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#each sortiert as a (a.id)}
					<tr
						class="cursor-pointer focus-within:bg-teal-50 hover:bg-flaeche-2"
						onclick={() => (location.href = `/artikel/${a.id}${data.query}`)}
					>
						<td class="w-10"><AuswahlZeile {auswahl} id={a.id} name={a.bezeichnung} /></td>
						<td class="whitespace-nowrap">{a.nummer}</td>
						<td
							><a
								href={resolve(`artikel/${a.id}${data.query}`)}
								class="font-semibold hover:text-teal-800 hover:underline">{a.bezeichnung}</a
							></td
						>
						<td>{a.einheit}</td>
						<td class="text-right whitespace-nowrap">{formatEuro(a.preisNettoCent)}</td>
						{#if !data.kleinunternehmer}<td class="text-right whitespace-nowrap"
								>{formatEuro(bruttoAusNettoCent(a.preisNettoCent, a.steuersatzHundertstel))}</td
							>{/if}
					</tr>
				{:else}
					<tr><td colspan="6" class="px-4 py-10 text-center text-leise">Noch keine Artikel.</td></tr
					>
				{/each}
			</tbody>
		</table>
	</div>
</main>
