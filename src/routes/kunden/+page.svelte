<script lang="ts">
	import { onDestroy } from 'svelte';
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
	let vorschau = $state<number | null>(null);
	// Kurz warten: Auf dem Weg zur Vorschau soll die Maus nicht jede überquerte Zeile auswählen
	let warten: ReturnType<typeof setTimeout> | undefined;
	const zeige = (id: number) => {
		clearTimeout(warten);
		warten = setTimeout(() => (vorschau = id), 150);
	};
	const zeigeSofort = (id: number) => {
		clearTimeout(warten);
		vorschau = id;
	};
	onDestroy(() => clearTimeout(warten));
	const kunde = $derived(sortiert.find((k) => k.id === vorschau) ?? sortiert[0]);
</script>

<svelte:head><title>Kunden · Rechenschaft</title></svelte:head>

<Kopfzeile titel="Kunden">
	{#snippet aktionen()}
		<a href={resolve('/kunden/neu')} class="knopf-primaer">
			<Icon name="plus" klasse="size-4" /><span>Kunde anlegen</span>
		</a>
	{/snippet}
</Kopfzeile>

<main class="space-y-3 p-3 md:px-6 md:py-4">
	<div class="flex flex-wrap items-center gap-4">
		<UrlSchalter name="archiv" label="Archivierte anzeigen" />
		<span class="text-sm text-leise">{data.kunden.length} Kunden</span>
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
			<li class="flex items-start gap-3 blatt p-3">
				<AuswahlZeile {auswahl} id={k.id} name={kundenName(k)} />
				<a href={resolve(`kunden/${k.id}${data.query}`)} class="min-w-0 flex-1">
					<span class="flex flex-wrap items-center gap-2">
						<span class="shrink-0 text-leise"
							><Icon name={k.typ === 'firma' ? 'firma' : 'person'} klasse="size-4" /></span
						>
						<span class="min-w-0 flex-1 truncate font-medium">{kundenName(k)}</span>
						<span class="text-klein text-leise tabular-nums">{k.nummer}</span>
					</span>
					{#if k.namenszusatz}<span class="block truncate text-klein text-leise"
							>{k.namenszusatz}</span
						>{/if}
					{#if k.plz || k.ort}<span class="mt-0.5 block truncate text-sm text-leise"
							>{[k.plz, k.ort].filter(Boolean).join(' ')}</span
						>{/if}
					{#if k.email || k.telefon || k.mobil}<span
							class="mt-0.5 block truncate text-klein text-leise"
							>{[k.email, k.telefon || k.mobil].filter(Boolean).join(' · ')}</span
						>{/if}
				</a>
			</li>
		{:else}
			<li class="blatt p-6 text-center text-sm text-leise">
				Keine Kunden gefunden. <a
					href={resolve('/einstellungen/import')}
					class="text-teal-700 underline">Aus invoiz importieren</a
				>?
			</li>
		{/each}
	</ul>
	<div class={kunde ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start xl:gap-5' : ''}>
		<div class="relative hidden max-h-[70dvh] scroll-py-12 overflow-auto blatt md:block">
			<SpaltenStil tabelle="kunden" />
			<table
				class="kontotabelle [&_td:not(:first-child)]:max-w-48 [&_td:not(:first-child)]:truncate"
				data-tabelle="kunden"
			>
				<thead class="sticky top-0 z-10">
					<tr>
						<th class="w-10"><AuswahlAlle {auswahl} ids={sortiert.map((k) => k.id)} /></th>
						<SortKopf spalte="nummer" label="Nr." />
						<th><span class="sr-only">Typ</span></th>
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
							class="cursor-pointer focus-within:bg-teal-50 hover:bg-flaeche-2 {kunde?.id === k.id
								? 'xl:zeile-gewaehlt'
								: ''}"
							onpointerenter={() => zeige(k.id)}
							onpointerleave={() => clearTimeout(warten)}
							onfocusin={() => zeigeSofort(k.id)}
							onclick={() => (location.href = `/kunden/${k.id}${data.query}`)}
						>
							<td class="w-10"><AuswahlZeile {auswahl} id={k.id} name={kundenName(k)} /></td>
							<td class="whitespace-nowrap">{k.nummer}</td>
							<td class="text-leise" title={k.typ === 'firma' ? 'Firma' : 'Privat'}
								><Icon name={k.typ === 'firma' ? 'firma' : 'person'} klasse="size-4" /></td
							>
							<td
								><a
									href={resolve(`kunden/${k.id}${data.query}`)}
									class="font-semibold hover:text-teal-800 hover:underline">{kundenName(k)}</a
								>{#if k.namenszusatz}<span class="block text-klein text-leise"
										>{k.namenszusatz}</span
									>{/if}</td
							>
							<td title={k.strasse}>{k.strasse}</td>
							<td class="whitespace-nowrap">{k.plz}</td>
							<td>{k.ort}</td>
							<td title={k.email}>{k.email}</td>
							<td class="whitespace-nowrap">{k.telefon || k.mobil}</td>
						</tr>
					{:else}
						<tr
							><td colspan="9" class="px-4 py-10 text-center text-leise"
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
		{#if kunde}
			<aside aria-label="Kundenvorschau" class="hidden blatt p-5 text-sm wrap-anywhere xl:block">
				<h2 class="ueberschrift-teil">{kundenName(kunde)}</h2>
				{#if kunde.namenszusatz}<p class="text-leise">{kunde.namenszusatz}</p>{/if}
				<dl class="mt-2 grid grid-cols-[6rem_1fr] gap-x-2 gap-y-1.5">
					<dt class="text-leise">Kunden-Nr.</dt>
					<dd>{kunde.nummer}</dd>
					{#if kunde.strasse || kunde.plz || kunde.ort}<dt class="text-leise">Anschrift</dt>
						<dd>
							{#if kunde.strasse}{kunde.strasse}<br />{/if}{kunde.plz}
							{kunde.ort}
						</dd>{/if}
					{#if kunde.email}<dt class="text-leise">E-Mail</dt>
						<dd>{kunde.email}</dd>{/if}
					{#if kunde.telefon}<dt class="text-leise">Telefon</dt>
						<dd>{kunde.telefon}</dd>{/if}
					{#if kunde.mobil}<dt class="text-leise">Mobil</dt>
						<dd>{kunde.mobil}</dd>{/if}
				</dl>
				<div class="mt-4 flex justify-end border-t border-linie pt-4">
					<a class="knopf-sekundaer" href={resolve(`kunden/${kunde.id}${data.query}`)}
						>Kunde öffnen</a
					>
				</div>
			</aside>
		{/if}
	</div>
</main>
