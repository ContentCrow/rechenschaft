<script lang="ts">
	import { resolve } from '$app/paths';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import SpaltenStil from '#lib/components/SpaltenStil.svelte';
	import BereichReiter from '#lib/components/BereichReiter.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatEuro } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import { METHODEN } from '#lib/domain/afa.js';
	import { SvelteSet } from 'svelte/reactivity';
	import AuswahlAlle from '#lib/components/AuswahlAlle.svelte';
	import AuswahlZeile from '#lib/components/AuswahlZeile.svelte';
	import KachelKopf from '#lib/components/KachelKopf.svelte';
	import AuswahlLeiste from '#lib/components/AuswahlLeiste.svelte';
	import Suchfeld from '#lib/components/Suchfeld.svelte';
	import SortKopf from '#lib/components/SortKopf.svelte';
	import { page } from '$app/state';
	import { ANLAGE_SPALTEN, sortiere, sortierungAus } from '#lib/domain/listen.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const auswahl = new SvelteSet<number>();
	const sortiert = $derived.by(() => {
		const { sort, richtung } = sortierungAus(page.url.searchParams);
		return sortiere(data.anlagen, ANLAGE_SPALTEN, sort, richtung);
	});
	const summeAk = $derived(data.anlagen.reduce((s, a) => s + a.anschaffungskostenCent, 0));
	const summeAfa = $derived(data.anlagen.reduce((s, a) => s + a.afaJahr, 0));
	const summeRest = $derived(data.anlagen.reduce((s, a) => s + a.restwert, 0));
</script>

<svelte:head><title>Anlagen · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Anlagen & Abschreibungen">
	{#snippet aktionen()}
		<a
			href={resolve('/anlagen/neu')}
			class="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 max-sm:px-2.5"
			><Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Anlage erfassen</span></a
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
		<InfoTipp
			text="Hier gehören Anschaffungen hin, die länger als ein Jahr genutzt werden und netto über 250 € kosten (z. B. Computer, Möbel, Kamera). Kleinere Käufe einfach als Ausgabe erfassen."
		/>
		<Suchfeld platzhalter="Bezeichnung, Bemerkung, Art" />
	</div>
	<AuswahlLeiste
		{auswahl}
		ergebnis={form && 'sammel' in form ? (form.sammel ?? null) : null}
		aktionen={[
			{
				wert: 'loeschen',
				label: 'Löschen',
				gefahr: true,
				frage: '{n} Anlagen samt Belegen endgültig löschen?',
				erfolg: 'Anlagen gelöscht'
			}
		]}
	/>
	<KachelKopf
		{auswahl}
		ids={sortiert.map((a) => a.id)}
		spalten={[
			['bezeichnung', 'Bezeichnung'],
			['angeschafft', 'Angeschafft'],
			['ak', 'Anschaffungskosten'],
			['afa', 'AfA'],
			['restwert', 'Restwert']
		]}
		zusatz="AfA {data.jahr}: {formatEuro(summeAfa)}"
	/>
	<ul class="space-y-2 md:hidden" aria-label="Anlagen">
		{#each sortiert as a (a.id)}
			<li class="flex items-start gap-3 rounded-lg bg-white p-3 shadow-sm">
				<AuswahlZeile {auswahl} id={a.id} name={a.bezeichnung} />
				<a href={resolve(`anlagen/${a.id}${page.url.search}`)} class="min-w-0 flex-1">
					<span class="flex items-start gap-2">
						<span class="min-w-0 flex-1 font-medium">{a.bezeichnung}</span>
						<span class="font-medium whitespace-nowrap tabular-nums"
							>{formatEuro(a.anschaffungskostenCent)}</span
						>
					</span>
					<span class="mt-0.5 block text-xs text-stone-500"
						>{formatDatum(a.anschaffungsdatum)} · {METHODEN[a.methode].kurz}{a.methode === 'linear'
							? ` · ${a.nutzungsdauerJahre} J.`
							: ''}{a.belege ? ' · 📎' : ''}</span
					>
					<span class="mt-0.5 flex gap-3 text-xs text-stone-600 tabular-nums">
						<span>AfA {data.jahr}: {formatEuro(a.afaJahr)}</span>
						<span class="ml-auto">Restwert {formatEuro(a.restwert)}</span>
					</span>
				</a>
			</li>
		{:else}
			<li class="rounded-lg bg-white p-6 text-center text-sm text-stone-500">
				Noch keine Anlagen erfasst.
			</li>
		{/each}
	</ul>
	<div class="relative hidden overflow-x-auto rounded-lg bg-white shadow-sm md:block">
		<SpaltenStil tabelle="anlagen" />
		<table class="w-full text-left text-sm" data-tabelle="anlagen">
			<thead class="border-b border-stone-200 text-stone-500">
				<tr>
					<th class="w-10 px-3 py-3"><AuswahlAlle {auswahl} ids={sortiert.map((a) => a.id)} /></th>
					<SortKopf spalte="bezeichnung" label="Bezeichnung" />
					<SortKopf spalte="angeschafft" label="Angeschafft" />
					<SortKopf spalte="methode" label="Abschreibung" />
					<SortKopf
						spalte="ak"
						label="Anschaffungskosten"
						rechts
						zusatz="Σ {formatEuro(summeAk)}"
					/>
					<SortKopf spalte="afa" label="AfA {data.jahr}" rechts zusatz="Σ {formatEuro(summeAfa)}" />
					<SortKopf
						spalte="restwert"
						label="Restwert 31.12."
						rechts
						zusatz="Σ {formatEuro(summeRest)}"
					/>
					<th class="px-2 py-3"><span class="sr-only">Belege</span></th>
				</tr>
			</thead>
			<tbody>
				{#each sortiert as a (a.id)}
					<tr
						class="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50"
						onclick={() => (location.href = `/anlagen/${a.id}${page.url.search}`)}
					>
						<td class="w-10 px-3 py-3"><AuswahlZeile {auswahl} id={a.id} name={a.bezeichnung} /></td
						>
						<td class="px-4 py-3"
							><a
								href={resolve(`anlagen/${a.id}${page.url.search}`)}
								class="font-medium hover:underline">{a.bezeichnung}</a
							></td
						>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums"
							>{formatDatum(a.anschaffungsdatum)}</td
						>
						<td class="px-4 py-3"
							>{METHODEN[a.methode].kurz}{a.methode === 'linear'
								? ` · ${a.nutzungsdauerJahre} J.`
								: ''}</td
						>
						<td class="px-4 py-3 text-right tabular-nums">{formatEuro(a.anschaffungskostenCent)}</td
						>
						<td class="px-4 py-3 text-right tabular-nums">{formatEuro(a.afaJahr)}</td>
						<td class="px-4 py-3 text-right tabular-nums">{formatEuro(a.restwert)}</td>
						<td class="px-2 py-3 text-stone-400">{a.belege ? '📎' : ''}</td>
					</tr>
				{:else}
					<tr
						><td colspan="8" class="px-4 py-10 text-center text-stone-500"
							>Noch keine Anlagen erfasst.</td
						></tr
					>
				{/each}
			</tbody>
		</table>
	</div>
</main>
