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
	const aus = $derived(page.data.ausgeblendeteSpalten?.angebote ?? []);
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
			<button class="knopf-primaer">
				<Icon name="plus" klasse="size-4" /><span>Angebot erstellen</span>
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

<main class="space-y-3 p-3 md:px-6 md:py-4">
	<div class="flex flex-wrap items-center gap-4">
		<nav class="flex flex-wrap gap-1 text-sm" aria-label="Filter">
			{#each tabs as [wert, label] (wert)}
				<a
					href={tabLink(wert)}
					data-sveltekit-replacestate
					class="filterpille"
					aria-current={filter === wert ? 'page' : undefined}
					>{label} <span class="text-klein tabular-nums">{anzahl(wert)}</span></a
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
				<a href={resolve(`angebote/${a.id}`)} class="block blatt p-3">
					<span class="flex flex-wrap items-center gap-2">
						<span class="font-medium tabular-nums">{a.nummer ?? 'Entwurf'}</span>
						<AngebotStatus status={a.anzeigeStatus} />
						<span class="ml-auto font-medium tabular-nums">{formatEuro(a.summeBruttoCent)}</span>
					</span>
					<span class="mt-0.5 block truncate text-sm">{a.kundeName || '–'}</span>
					<span class="mt-0.5 block text-klein text-leise tabular-nums"
						>{formatDatum(a.angebotsdatum)}{a.gueltigBis
							? ` · gültig bis ${formatDatum(a.gueltigBis)}`
							: ''}{a.rechnungNummer ? ` · Rechnung ${a.rechnungNummer}` : ''}</span
					>
				</a>
			</li>
		{:else}
			<li class="blatt p-6 text-center text-sm text-leise">Keine Angebote.</li>
		{/each}
	</ul>

	<div class="relative hidden max-h-[70dvh] scroll-py-12 overflow-auto blatt md:block">
		<SpaltenStil tabelle="angebote" />
		<table class="kontotabelle" data-tabelle="angebote">
			<thead class="sticky top-0 z-10">
				<tr>
					<th>Nr.</th>
					<th>Status</th>
					<th>Kunde</th>
					<th>Angebotsdatum</th>
					<th>Gültig bis</th>
					<th>Rechnung</th>
					<th class="text-right whitespace-nowrap">Betrag</th>
				</tr>
			</thead>
			<tbody>
				{#each sichtbar as a (a.id)}
					<tr class="focus-within:bg-teal-50 hover:bg-flaeche-2">
						<td class="whitespace-nowrap"
							><a
								href={resolve(`angebote/${a.id}`)}
								class="font-semibold hover:text-teal-800 hover:underline">{a.nummer ?? 'Entwurf'}</a
							></td
						>
						<td><AngebotStatus status={a.anzeigeStatus} /></td>
						<td>{a.kundeName || '–'}</td>
						<td class="whitespace-nowrap">{formatDatum(a.angebotsdatum)}</td>
						<td class="whitespace-nowrap {a.anzeigeStatus === 'abgelaufen' ? 'text-klaeren' : ''}"
							>{formatDatum(a.gueltigBis)}</td
						>
						<td class="whitespace-nowrap">
							{#if a.rechnungId}<a
									href={resolve(`rechnungen/${a.rechnungId}`)}
									class="text-teal-800 hover:underline">{a.rechnungNummer}</a
								>{/if}
						</td>
						<td class="text-right whitespace-nowrap">{formatEuro(a.summeBruttoCent)}</td>
					</tr>
				{:else}
					<tr><td colspan="7" class="px-4 py-10 text-center text-leise">Keine Angebote.</td></tr>
				{/each}
			</tbody>
			{#if !aus.includes('betrag')}<tfoot class="sticky bottom-0 bg-flaeche"
					><tr
						><td class="whitespace-nowrap">Offen gesamt</td><td></td><td></td><td></td><td></td><td
						></td><td class="text-right whitespace-nowrap"
							><span class="endsumme">{formatEuro(summeOffen)}</span></td
						></tr
					></tfoot
				>{/if}
		</table>
	</div>
</main>
