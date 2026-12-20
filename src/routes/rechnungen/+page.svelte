<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitQuery } from '#lib/domain/query.js';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import BereichReiter from '#lib/components/BereichReiter.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import { formatEuro } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import { filtereRechnungen, passtFilter } from '#lib/domain/rechnungFilter.js';
	import { RECHNUNG_SPALTEN, sortiere, sortierungAus } from '#lib/domain/listen.js';
	import Suchfeld from '#lib/components/Suchfeld.svelte';
	import SortKopf from '#lib/components/SortKopf.svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import AuswahlAlle from '#lib/components/AuswahlAlle.svelte';
	import AuswahlZeile from '#lib/components/AuswahlZeile.svelte';
	import KachelKopf from '#lib/components/KachelKopf.svelte';
	import AuswahlLeiste from '#lib/components/AuswahlLeiste.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const aus = $derived(page.data.ausgeblendeteSpalten?.rechnungen ?? []);
	const zeige = (k: string) => !aus.includes(k);
	const auswahl = new SvelteSet<number>();

	const tabs = [
		['alle', 'Alle'],
		['entwurf', 'Entwürfe'],
		['offen', 'Offen'],
		['ueberfaellig', 'Überfällig'],
		['bezahlt', 'Bezahlt'],
		['storniert', 'Storniert']
	] as const;
	const filter = $derived(page.url.searchParams.get('status') ?? 'alle');
	const suche = $derived(page.url.searchParams.get('q') ?? '');

	const sichtbar = $derived.by(() => {
		const { sort, richtung } = sortierungAus(page.url.searchParams);
		return sortiere(
			filtereRechnungen(data.rechnungen, filter, suche),
			RECHNUNG_SPALTEN,
			sort,
			richtung
		);
	});
	/** Filter, Suche und Sortierung mitgeben, damit das Blättern dieser Reihenfolge folgt. */
	const detail = (id: number) => resolve(`rechnungen/${id}${page.url.search}`);
	const tabLink = (wert: string) =>
		resolve(`rechnungen${mitQuery(page.url.search, { status: wert === 'alle' ? null : wert })}`);
	// Summen ohne Stornos und stornierte Rechnungen
	const zaehlend = $derived(
		sichtbar.filter(
			(r) => r.typ === 'rechnung' && r.status !== 'storniert' && r.status !== 'entwurf'
		)
	);
	const summe = $derived(zaehlend.reduce((s, r) => s + r.summeBruttoCent, 0));
	const offen = $derived(zaehlend.reduce((s, r) => s + r.offenCent, 0));
	const anzahl = (f: string) => data.rechnungen.filter((r) => passtFilter(r, f)).length;
</script>

<svelte:head><title>Rechnungen · Rechenschaft</title></svelte:head>

<Kopfzeile titel="Rechnungen">
	{#snippet aktionen()}
		<form method="POST" action={aktion('neu')}>
			<button
				class="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 max-sm:px-2.5"
			>
				<Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Rechnung erstellen</span>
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
		<InfoTipp text="Summen ohne Entwürfe, Stornorechnungen und stornierte Rechnungen." />
		<Suchfeld platzhalter="Nummer oder Kunde" />
	</div>

	<AuswahlLeiste
		{auswahl}
		ergebnis={form && 'sammel' in form ? (form.sammel ?? null) : null}
		aktionen={[
			{
				wert: 'loeschen',
				label: 'Entwürfe löschen',
				gefahr: true,
				frage:
					'Ausgewählte Entwürfe löschen? Abgeschlossene Rechnungen werden übersprungen – sie lassen sich nur stornieren.',
				erfolg: 'Entwürfe gelöscht'
			}
		]}
	/>
	<KachelKopf
		{auswahl}
		ids={sichtbar.map((r) => r.id)}
		spalten={[
			['nummer', 'Nr.'],
			['kunde', 'Kunde'],
			['rechnungsdatum', 'Rechnungsdatum'],
			['faellig', 'Fällig'],
			['zahlungsdatum', 'Zahlungsdatum'],
			['betrag', 'Betrag'],
			['offen', 'Offen']
		]}
		zusatz="Σ {formatEuro(summe)}"
	/>
	<ul class="space-y-2 md:hidden" aria-label="Rechnungen">
		{#each sichtbar as r (r.id)}
			<li class="flex items-start gap-3 rounded-lg bg-white p-3 shadow-sm">
				<AuswahlZeile {auswahl} id={r.id} name={r.nummer ?? 'Entwurf'} />
				<a href={detail(r.id)} class="min-w-0 flex-1">
					<span class="flex items-center gap-2">
						<span class="font-medium tabular-nums">{r.nummer ?? 'Entwurf'}</span>
						<StatusBadge status={r.status} ueberfaellig={r.ueberfaellig} typ={r.typ} />
						<span class="ml-auto font-medium whitespace-nowrap tabular-nums"
							>{formatEuro(r.summeBruttoCent)}</span
						>
					</span>
					<span class="mt-0.5 block truncate text-sm">{r.kundeName || '–'}</span>
					<span class="mt-0.5 flex flex-wrap gap-x-3 text-xs text-stone-500 tabular-nums">
						<span>{formatDatum(r.rechnungsdatum)}</span>
						{#if r.status === 'bezahlt' && r.zahlungsdatum}<span
								>bezahlt {formatDatum(r.zahlungsdatum)}{#if r.zahlungsdatumVorlaeufig}<span
										class="ml-0.5 text-amber-700">≈</span
									>{/if}</span
							>{:else if r.typ === 'rechnung' && r.faelligAm && r.status !== 'entwurf'}<span
								>fällig {formatDatum(r.faelligAm)}</span
							>{/if}
						{#if r.offenCent}<span class="ml-auto text-amber-800"
								>offen {formatEuro(r.offenCent)}</span
							>{/if}
					</span>
				</a>
			</li>
		{:else}
			<li class="rounded-lg bg-white p-6 text-center text-sm text-stone-500">Keine Rechnungen.</li>
		{/each}
	</ul>
	<div class="relative hidden overflow-x-auto rounded-lg bg-white shadow-sm md:block">
		<table class="w-full text-left text-sm">
			<thead class="border-b border-stone-200 text-stone-500">
				<tr>
					<th class="w-10 px-3 py-3"><AuswahlAlle {auswahl} ids={sichtbar.map((r) => r.id)} /></th>
					<SortKopf spalte="nummer" label="Nr." />
					{#if zeige('status')}<SortKopf spalte="status" label="Status" />{/if}
					{#if zeige('kunde')}<SortKopf spalte="kunde" label="Kunde" />{/if}
					{#if zeige('rechnungsdatum')}<SortKopf
							spalte="rechnungsdatum"
							label="Rechnungsdatum"
						/>{/if}
					{#if zeige('faellig')}<SortKopf spalte="faellig" label="Fällig" />{/if}
					{#if zeige('zahlungsdatum')}<SortKopf spalte="zahlungsdatum" label="Zahlungsdatum" />{/if}
					{#if zeige('betrag')}<SortKopf
							spalte="betrag"
							label="Betrag"
							rechts
							zusatz="Σ {formatEuro(summe)}"
						/>{/if}
					{#if zeige('offen')}<SortKopf
							spalte="offen"
							label="Offen"
							rechts
							zusatz="Σ {formatEuro(offen)}"
						/>{/if}
				</tr>
			</thead>
			<tbody>
				{#each sichtbar as r (r.id)}
					<tr
						class="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50"
						onclick={() => goto(detail(r.id))}
					>
						<td class="w-10 px-3 py-3"
							><AuswahlZeile {auswahl} id={r.id} name={r.nummer ?? 'Entwurf'} /></td
						>
						<td class="px-4 py-3 whitespace-nowrap tabular-nums"
							><a href={detail(r.id)} class="font-medium hover:underline">{r.nummer ?? '–'}</a></td
						>
						{#if zeige('status')}<td class="px-4 py-3"
								><StatusBadge status={r.status} ueberfaellig={r.ueberfaellig} typ={r.typ} /></td
							>{/if}
						{#if zeige('kunde')}<td class="px-4 py-3">{r.kundeName || '–'}</td>{/if}
						{#if zeige('rechnungsdatum')}<td class="px-4 py-3 whitespace-nowrap tabular-nums"
								>{formatDatum(r.rechnungsdatum)}</td
							>{/if}
						{#if zeige('faellig')}<td class="px-4 py-3 whitespace-nowrap tabular-nums"
								>{r.typ === 'rechnung' ? formatDatum(r.faelligAm) : ''}</td
							>{/if}
						{#if zeige('zahlungsdatum')}<td class="px-4 py-3 whitespace-nowrap tabular-nums"
								>{#if r.status === 'bezahlt' && r.zahlungsdatum}{formatDatum(
										r.zahlungsdatum
									)}{#if r.zahlungsdatumVorlaeufig}<span
											class="ml-1 text-amber-700"
											title="Vorläufig: Rechnungsdatum aus dem invoiz-Import – tatsächliches Zahlungsdatum bitte prüfen"
											>≈</span
										>{/if}{/if}</td
							>{/if}
						{#if zeige('betrag')}<td class="px-4 py-3 text-right whitespace-nowrap tabular-nums"
								>{formatEuro(r.summeBruttoCent)}</td
							>{/if}
						{#if zeige('offen')}<td class="px-4 py-3 text-right whitespace-nowrap tabular-nums"
								>{r.offenCent ? formatEuro(r.offenCent) : ''}</td
							>{/if}
					</tr>
				{:else}
					<tr
						><td colspan={9 - aus.length} class="px-4 py-10 text-center text-stone-500"
							>Keine Rechnungen.</td
						></tr
					>
				{/each}
			</tbody>
		</table>
	</div>
</main>
