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
	const aus = $derived(page.data.ausgeblendeteSpalten?.anlagen ?? []);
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
		<a href={resolve('/anlagen/neu')} class="knopf-primaer"
			><Icon name="plus" klasse="size-4" /><span>Anlage erfassen</span></a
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
			<li class="flex items-start gap-3 blatt p-3">
				<AuswahlZeile {auswahl} id={a.id} name={a.bezeichnung} />
				<a href={resolve(`anlagen/${a.id}${page.url.search}`)} class="min-w-0 flex-1">
					<span class="flex items-start gap-2">
						<span class="min-w-0 flex-1 font-medium">{a.bezeichnung}</span>
						<span class="font-medium whitespace-nowrap tabular-nums"
							>{formatEuro(a.anschaffungskostenCent)}</span
						>
					</span>
					<span class="mt-0.5 block text-klein text-leise"
						>{formatDatum(a.anschaffungsdatum)} · {METHODEN[a.methode].kurz}{a.methode === 'linear'
							? ` · ${a.nutzungsdauerJahre} J.`
							: ''}{a.belege ? ' · 📎' : ''}</span
					>
					<span class="mt-0.5 flex gap-3 text-klein text-leise tabular-nums">
						<span>AfA {data.jahr}: {formatEuro(a.afaJahr)}</span>
						<span class="ml-auto">Restwert {formatEuro(a.restwert)}</span>
					</span>
				</a>
			</li>
		{:else}
			<li class="blatt p-6 text-center text-sm text-leise">Noch keine Anlagen erfasst.</li>
		{/each}
	</ul>
	<div class="relative hidden max-h-[70dvh] scroll-py-12 overflow-auto blatt md:block">
		<SpaltenStil tabelle="anlagen" />
		<table class="kontotabelle" data-tabelle="anlagen">
			<thead class="sticky top-0 z-10">
				<tr>
					<th class="w-10"><AuswahlAlle {auswahl} ids={sortiert.map((a) => a.id)} /></th>
					<SortKopf spalte="bezeichnung" label="Bezeichnung" />
					<SortKopf spalte="angeschafft" label="Angeschafft" />
					<SortKopf spalte="methode" label="Abschreibung" />
					<SortKopf spalte="ak" label="Anschaffungskosten" rechts />
					<SortKopf spalte="afa" label="AfA {data.jahr}" rechts />
					<SortKopf spalte="restwert" label="Restwert 31.12." rechts />
					<th><span class="sr-only">Belege</span></th>
				</tr>
			</thead>
			<tbody>
				{#each sortiert as a (a.id)}
					<tr
						class="cursor-pointer focus-within:bg-teal-50 hover:bg-flaeche-2"
						onclick={() => (location.href = `/anlagen/${a.id}${page.url.search}`)}
					>
						<td class="w-10"><AuswahlZeile {auswahl} id={a.id} name={a.bezeichnung} /></td>
						<td
							><a
								href={resolve(`anlagen/${a.id}${page.url.search}`)}
								class="font-semibold hover:text-teal-800 hover:underline">{a.bezeichnung}</a
							></td
						>
						<td class="whitespace-nowrap">{formatDatum(a.anschaffungsdatum)}</td>
						<td
							>{METHODEN[a.methode].kurz}{a.methode === 'linear'
								? ` · ${a.nutzungsdauerJahre} J.`
								: ''}</td
						>
						<td class="text-right whitespace-nowrap">{formatEuro(a.anschaffungskostenCent)}</td>
						<td class="text-right whitespace-nowrap">{formatEuro(a.afaJahr)}</td>
						<td class="text-right whitespace-nowrap">{formatEuro(a.restwert)}</td>
						<td class="text-leise">{a.belege ? '📎' : ''}</td>
					</tr>
				{:else}
					<tr
						><td colspan="8" class="px-4 py-10 text-center text-leise"
							>Noch keine Anlagen erfasst.</td
						></tr
					>
				{/each}
			</tbody>
			{#if sortiert.length && ['ak', 'afa', 'restwert'].some((s) => !aus.includes(s))}<tfoot
					class="sticky bottom-0 bg-flaeche"
					><tr
						><td></td><td class="whitespace-nowrap">Summe</td><td></td><td></td><td
							class="text-right whitespace-nowrap"
							><span class="endsumme">{formatEuro(summeAk)}</span></td
						><td class="text-right whitespace-nowrap"
							><span class="endsumme">{formatEuro(summeAfa)}</span></td
						><td class="text-right whitespace-nowrap"
							><span class="endsumme">{formatEuro(summeRest)}</span></td
						><td></td></tr
					></tfoot
				>{/if}
		</table>
	</div>
</main>
