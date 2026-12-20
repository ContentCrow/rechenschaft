<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitQuery } from '#lib/domain/query.js';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { page } from '$app/state';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import SpaltenStil from '#lib/components/SpaltenStil.svelte';
	import BereichReiter from '#lib/components/BereichReiter.svelte';
	import Suchfeld from '#lib/components/Suchfeld.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import AngebotStatus from '#lib/components/AngebotStatus.svelte';
	import { formatDatum } from '#lib/domain/datum.js';
	import { formatEuro } from '#lib/domain/geld.js';
	import { sucheIn } from '#lib/domain/listen.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const tabs = [
		['alle', 'Alle'],
		['entwurf', 'Entwürfe'],
		['offen', 'Offen'],
		['abgelaufen', 'Abgelaufen'],
		['angenommen', 'Angenommen'],
		['abgelehnt', 'Abgelehnt']
	] as const;
	const filter = $derived(page.url.searchParams.get('status') ?? 'alle');
	const sichtbar = $derived(
		sucheIn(
			data.angebote.filter((a) => filter === 'alle' || a.anzeigeStatus === filter),
			page.url.searchParams.get('q') ?? '',
			(a) => [a.nummer, a.kundeName, a.titel]
		)
	);
	const anzahl = (f: string) =>
		data.angebote.filter((a) => f === 'alle' || a.anzeigeStatus === f).length;
	const tabLink = (wert: string) =>
		resolve(`angebote${mitQuery(page.url.search, { status: wert === 'alle' ? null : wert })}`);
	const summeOffen = $derived(
		data.angebote
			.filter((a) => a.anzeigeStatus === 'offen')
			.reduce((s, a) => s + a.summeBruttoCent, 0)
	);
</script>

<svelte:head><title>Angebote · Rechenschaft</title></svelte:head>

<Kopfzeile titel="Angebote">
	{#snippet aktionen()}
		<form method="POST" action={aktion('neu')}>
			<button
				class="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 max-sm:px-2.5"
			>
				<Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Angebot erstellen</span>
			</button>
		</form>
	{/snippet}
</Kopfzeile>
<BereichReiter
	reiter={[
		{ href: '/rechnungen', label: 'Rechnungen' },
		{ href: '/angebote', label: 'Angebote', modul: 'angebote' }
	]}
/>

<main class="space-y-4 p-3 md:p-6">
	<div class="flex flex-wrap items-center gap-4">
		<nav class="flex flex-wrap gap-1 text-sm" aria-label="Filter">
			{#each tabs as [wert, label] (wert)}
				<a
					href={tabLink(wert)}
					data-sveltekit-replacestate
					class="rounded-full px-3 py-1.5 {filter === wert
						? 'bg-stone-900 text-white'
						: 'text-stone-600 hover:bg-stone-200'}"
					aria-current={filter === wert ? 'page' : undefined}
					>{label} <span class="opacity-60">{anzahl(wert)}</span></a
				>
			{/each}
		</nav>
		<InfoTipp
			text="Angebote zählen nicht zu Umsatz, EÜR oder Kleinunternehmergrenze – erst die Rechnung dazu."
		/>
		<Suchfeld platzhalter="Nummer oder Kunde" />
	</div>

	<ul class="space-y-2 md:hidden" aria-label="Angebote">
		{#each sichtbar as a (a.id)}
			<li>
				<a href={resolve(`angebote/${a.id}`)} class="block rounded-lg bg-white p-3 shadow-sm">
					<span class="flex items-center gap-2">
						<span class="font-medium tabular-nums">{a.nummer ?? 'Entwurf'}</span>
						<AngebotStatus status={a.anzeigeStatus} />
						<span class="ml-auto font-medium tabular-nums">{formatEuro(a.summeBruttoCent)}</span>
					</span>
					<span class="mt-0.5 block truncate text-sm">{a.kundeName || '–'}</span>
					<span class="mt-0.5 block text-xs text-stone-500 tabular-nums"
						>{formatDatum(a.angebotsdatum)}{a.gueltigBis
							? ` · gültig bis ${formatDatum(a.gueltigBis)}`
							: ''}{a.rechnungNummer ? ` · Rechnung ${a.rechnungNummer}` : ''}</span
					>
				</a>
			</li>
		{:else}
			<li class="rounded-lg bg-white p-6 text-center text-sm text-stone-500">Keine Angebote.</li>
		{/each}
	</ul>

	<div class="relative hidden overflow-x-auto rounded-lg bg-white shadow-sm md:block">
		<SpaltenStil tabelle="angebote" />
		<table class="w-full text-left text-sm" data-tabelle="angebote">
			<thead class="border-b border-stone-200 text-stone-500">
				<tr>
					<th class="px-4 py-3 font-medium">Nr.</th>
					<th class="px-4 py-3 font-medium">Status</th>
					<th class="px-4 py-3 font-medium">Kunde</th>
					<th class="px-4 py-3 font-medium">Angebotsdatum</th>
					<th class="px-4 py-3 font-medium">Gültig bis</th>
					<th class="px-4 py-3 font-medium">Rechnung</th>
					<th class="px-4 py-3 text-right font-medium"
						>Betrag<span class="block text-xs font-normal">Σ offen {formatEuro(summeOffen)}</span
						></th
					>
				</tr>
			</thead>
			<tbody>
				{#each sichtbar as a (a.id)}
					<tr class="border-b border-stone-100 last:border-0 hover:bg-stone-50">
						<td class="px-4 py-3 whitespace-nowrap tabular-nums"
							><a href={resolve(`angebote/${a.id}`)} class="font-medium hover:underline"
								>{a.nummer ?? 'Entwurf'}</a
							></td
						>
						<td class="px-4 py-3"><AngebotStatus status={a.anzeigeStatus} /></td>
						<td class="px-4 py-3">{a.kundeName || '–'}</td>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums">{formatDatum(a.angebotsdatum)}</td>
						<td
							class="px-4 py-3 whitespace-nowrap tabular-nums {a.anzeigeStatus === 'abgelaufen'
								? 'text-amber-800'
								: ''}">{formatDatum(a.gueltigBis)}</td
						>
						<td class="px-4 py-3 whitespace-nowrap">
							{#if a.rechnungId}<a
									href={resolve(`rechnungen/${a.rechnungId}`)}
									class="text-teal-700 hover:underline">{a.rechnungNummer}</a
								>{/if}
						</td>
						<td class="px-4 py-3 text-right whitespace-nowrap tabular-nums"
							>{formatEuro(a.summeBruttoCent)}</td
						>
					</tr>
				{:else}
					<tr><td colspan="7" class="px-4 py-10 text-center text-stone-500">Keine Angebote.</td></tr
					>
				{/each}
			</tbody>
		</table>
	</div>
</main>
