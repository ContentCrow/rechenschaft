<script lang="ts">
	import { resolve } from '$app/paths';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import SpaltenStil from '#lib/components/SpaltenStil.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { kundenName } from '#lib/domain/kunde.js';
	import { SvelteSet } from 'svelte/reactivity';
	import AuswahlAlle from '#lib/components/AuswahlAlle.svelte';
	import AuswahlZeile from '#lib/components/AuswahlZeile.svelte';
	import KachelKopf from '#lib/components/KachelKopf.svelte';
	import AuswahlLeiste from '#lib/components/AuswahlLeiste.svelte';
	import Suchfeld from '#lib/components/Suchfeld.svelte';
	import SortKopf from '#lib/components/SortKopf.svelte';
	import UrlSchalter from '#lib/components/UrlSchalter.svelte';
	import { page } from '$app/state';
	import { KUNDE_SPALTEN, sortiere, sortierungAus } from '#lib/domain/listen.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const auswahl = new SvelteSet<number>();
	const sortiert = $derived.by(() => {
		const { sort, richtung } = sortierungAus(page.url.searchParams);
		return sortiere(data.kunden, KUNDE_SPALTEN, sort, richtung);
	});
</script>

<svelte:head><title>Kunden · Rechenschaft</title></svelte:head>

<Kopfzeile titel="Kunden">
	{#snippet aktionen()}
		<a
			href={resolve('/kunden/neu')}
			class="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 max-sm:px-2.5"
		>
			<Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Kunde anlegen</span>
		</a>
	{/snippet}
</Kopfzeile>

<main class="space-y-4 p-3 md:p-6">
	<div class="flex flex-wrap items-center gap-4">
		<UrlSchalter name="archiv" label="Archivierte anzeigen" />
		<span class="text-sm text-stone-500">{data.kunden.length} Kunden</span>
		<Suchfeld platzhalter="Nr., Name, Ort, E-Mail, Telefon" />
	</div>

	<AuswahlLeiste
		{auswahl}
		ergebnis={form && 'sammel' in form ? (form.sammel ?? null) : null}
		aktionen={[
			data.archiviert
				? {
						wert: 'wiederherstellen',
						label: 'Wiederherstellen',
						erfolg: 'Kunden wiederhergestellt'
					}
				: { wert: 'archivieren', label: 'Archivieren', erfolg: 'Kunden archiviert' },
			{
				wert: 'loeschen',
				label: 'Löschen',
				gefahr: true,
				frage:
					'{n} Kunden endgültig löschen? Kunden mit Rechnungen werden übersprungen (nur archivierbar).',
				erfolg: 'Kunden gelöscht'
			}
		]}
	/>
	<KachelKopf
		{auswahl}
		ids={sortiert.map((k) => k.id)}
		spalten={[
			['nummer', 'Nr.'],
			['name', 'Name'],
			['plz', 'PLZ'],
			['ort', 'Ort']
		]}
	/>
	<ul class="space-y-2 md:hidden" aria-label="Kunden">
		{#each sortiert as k (k.id)}
			<li class="flex items-start gap-3 rounded-lg bg-white p-3 shadow-sm">
				<AuswahlZeile {auswahl} id={k.id} name={kundenName(k)} />
				<a href={resolve(`kunden/${k.id}${data.query}`)} class="min-w-0 flex-1">
					<span class="flex items-center gap-2">
						<span class="shrink-0 text-stone-400"
							><Icon name={k.typ === 'firma' ? 'firma' : 'person'} klasse="size-4" /></span
						>
						<span class="min-w-0 flex-1 truncate font-medium">{kundenName(k)}</span>
						<span class="text-xs text-stone-500 tabular-nums">{k.nummer}</span>
					</span>
					{#if k.namenszusatz}<span class="block truncate text-xs text-stone-500"
							>{k.namenszusatz}</span
						>{/if}
					{#if k.plz || k.ort}<span class="mt-0.5 block truncate text-sm text-stone-600"
							>{[k.plz, k.ort].filter(Boolean).join(' ')}</span
						>{/if}
					{#if k.email || k.telefon || k.mobil}<span
							class="mt-0.5 block truncate text-xs text-stone-500"
							>{[k.email, k.telefon || k.mobil].filter(Boolean).join(' · ')}</span
						>{/if}
				</a>
			</li>
		{:else}
			<li class="rounded-lg bg-white p-6 text-center text-sm text-stone-500">
				Keine Kunden gefunden. <a
					href={resolve('/einstellungen/import')}
					class="text-teal-700 underline">Aus invoiz importieren</a
				>?
			</li>
		{/each}
	</ul>
	<div class="relative hidden overflow-x-auto rounded-lg bg-white shadow-sm md:block">
		<SpaltenStil tabelle="kunden" />
		<table class="w-full text-left text-sm" data-tabelle="kunden">
			<thead class="border-b border-stone-200 text-stone-500">
				<tr>
					<th class="w-10 px-3 py-3"><AuswahlAlle {auswahl} ids={sortiert.map((k) => k.id)} /></th>
					<SortKopf spalte="nummer" label="Nr." />
					<th class="px-2 py-3 font-medium"><span class="sr-only">Typ</span></th>
					<SortKopf spalte="name" label="Name" />
					<SortKopf spalte="strasse" label="Straße" />
					<SortKopf spalte="plz" label="PLZ" />
					<SortKopf spalte="ort" label="Ort" />
					<SortKopf spalte="email" label="E-Mail" />
					<SortKopf spalte="telefon" label="Telefon" />
				</tr>
			</thead>
			<tbody>
				{#each sortiert as k (k.id)}
					<tr
						class="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50"
						onclick={() => (location.href = `/kunden/${k.id}${data.query}`)}
					>
						<td class="w-10 px-3 py-3"><AuswahlZeile {auswahl} id={k.id} name={kundenName(k)} /></td
						>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums">{k.nummer}</td>
						<td class="px-2 py-3 text-stone-400" title={k.typ === 'firma' ? 'Firma' : 'Privat'}
							><Icon name={k.typ === 'firma' ? 'firma' : 'person'} klasse="size-4" /></td
						>
						<td class="px-4 py-3"
							><a href={resolve(`kunden/${k.id}${data.query}`)} class="font-medium hover:underline"
								>{kundenName(k)}</a
							>{#if k.namenszusatz}<span class="block text-xs text-stone-500">{k.namenszusatz}</span
								>{/if}</td
						>
						<td class="px-4 py-3">{k.strasse}</td>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums">{k.plz}</td>
						<td class="px-4 py-3">{k.ort}</td>
						<td class="px-4 py-3">{k.email}</td>
						<td class="px-4 py-3 whitespace-nowrap">{k.telefon || k.mobil}</td>
					</tr>
				{:else}
					<tr
						><td colspan="9" class="px-4 py-10 text-center text-stone-500"
							>Keine Kunden gefunden. <a
								href={resolve('/einstellungen/import')}
								class="text-teal-700 underline">Aus invoiz importieren</a
							>?</td
						></tr
					>
				{/each}
			</tbody>
		</table>
	</div>
</main>
