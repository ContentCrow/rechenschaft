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
			<button class="knopf-primaer">
				<Icon name="plus" klasse="size-4" /><span>Rechnung erstellen</span>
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
			<li class="flex items-start gap-3 blatt p-3">
				<AuswahlZeile {auswahl} id={r.id} name={r.nummer ?? 'Entwurf'} />
				<a href={detail(r.id)} class="min-w-0 flex-1">
					<span class="flex flex-wrap items-center gap-2">
						<span class="font-medium tabular-nums">{r.nummer ?? 'Entwurf'}</span>
						<StatusBadge status={r.status} ueberfaellig={r.ueberfaellig} typ={r.typ} />
						<span class="ml-auto font-medium whitespace-nowrap tabular-nums"
							>{formatEuro(r.summeBruttoCent)}</span
						>
					</span>
					<span class="mt-0.5 block truncate text-sm">{r.kundeName || '–'}</span>
					<span class="mt-0.5 flex flex-wrap gap-x-3 text-klein text-leise tabular-nums">
						<span>{formatDatum(r.rechnungsdatum)}</span>
						{#if r.status === 'bezahlt' && r.zahlungsdatum}<span
								>bezahlt {formatDatum(r.zahlungsdatum)}{#if r.zahlungsdatumVorlaeufig}<span
										class="ml-0.5 text-klaeren">≈</span
									>{/if}</span
							>{:else if r.typ === 'rechnung' && r.faelligAm && r.status !== 'entwurf'}<span
								>fällig {formatDatum(r.faelligAm)}</span
							>{/if}
						{#if r.offenCent}<span class="ml-auto {r.ueberfaellig ? 'text-rot' : 'text-teal-800'}"
								>offen {formatEuro(r.offenCent)}</span
							>{/if}
					</span>
				</a>
			</li>
		{:else}
			<li class="blatt p-6 text-center text-sm text-leise">Keine Rechnungen.</li>
		{/each}
	</ul>
	<div class="relative hidden max-h-[70dvh] scroll-py-12 overflow-auto blatt md:block">
		<table class="kontotabelle">
			<thead class="sticky top-0 z-10">
				<tr>
					<th class="w-10"><AuswahlAlle {auswahl} ids={sichtbar.map((r) => r.id)} /></th>
					<SortKopf spalte="nummer" label="Nr." />
					{#if zeige('status')}<SortKopf spalte="status" label="Status" />{/if}
					{#if zeige('kunde')}<SortKopf spalte="kunde" label="Kunde" />{/if}
					{#if zeige('rechnungsdatum')}<SortKopf
							spalte="rechnungsdatum"
							label="Rechnungsdatum"
						/>{/if}
					{#if zeige('faellig')}<SortKopf spalte="faellig" label="Fällig" />{/if}
					{#if zeige('zahlungsdatum')}<SortKopf spalte="zahlungsdatum" label="Zahlungsdatum" />{/if}
					{#if zeige('betrag')}<SortKopf spalte="betrag" label="Betrag" rechts />{/if}
					{#if zeige('offen')}<SortKopf spalte="offen" label="Offen" rechts />{/if}
				</tr>
			</thead>
			<tbody>
				{#each sichtbar as r (r.id)}
					<tr
						class="cursor-pointer focus-within:bg-teal-50 hover:bg-flaeche-2"
						onclick={() => goto(detail(r.id))}
					>
						<td class="w-10"><AuswahlZeile {auswahl} id={r.id} name={r.nummer ?? 'Entwurf'} /></td>
						<td class="whitespace-nowrap"
							><a href={detail(r.id)} class="font-semibold hover:text-teal-800 hover:underline"
								>{r.nummer ?? '–'}</a
							></td
						>
						{#if zeige('status')}<td
								><StatusBadge status={r.status} ueberfaellig={r.ueberfaellig} typ={r.typ} /></td
							>{/if}
						{#if zeige('kunde')}<td>{r.kundeName || '–'}</td>{/if}
						{#if zeige('rechnungsdatum')}<td class="whitespace-nowrap"
								>{formatDatum(r.rechnungsdatum)}</td
							>{/if}
						{#if zeige('faellig')}<td class="whitespace-nowrap"
								>{r.typ === 'rechnung' ? formatDatum(r.faelligAm) : ''}</td
							>{/if}
						{#if zeige('zahlungsdatum')}<td class="whitespace-nowrap"
								>{#if r.status === 'bezahlt' && r.zahlungsdatum}{formatDatum(
										r.zahlungsdatum
									)}{#if r.zahlungsdatumVorlaeufig}<span
											class="ml-1 text-klaeren"
											title="Vorläufig: Rechnungsdatum aus dem invoiz-Import – tatsächliches Zahlungsdatum bitte prüfen"
											>≈</span
										>{/if}{/if}</td
							>{/if}
						{#if zeige('betrag')}<td class="text-right whitespace-nowrap"
								>{formatEuro(r.summeBruttoCent)}</td
							>{/if}
						{#if zeige('offen')}<td
								class="text-right whitespace-nowrap {r.ueberfaellig ? 'text-rot' : ''}"
								>{r.offenCent ? formatEuro(r.offenCent) : ''}</td
							>{/if}
					</tr>
				{:else}
					<tr
						><td colspan={9 - aus.length} class="px-4 py-10 text-center text-leise"
							>Keine Rechnungen.</td
						></tr
					>
				{/each}
			</tbody>
			{#if zeige('betrag') || zeige('offen')}<tfoot class="sticky bottom-0 bg-flaeche"
					><tr
						><td></td><td class="whitespace-nowrap">Summe</td
						>{#each ['status', 'kunde', 'rechnungsdatum', 'faellig', 'zahlungsdatum'] as spalte (spalte)}{#if zeige(spalte)}<td
								></td>{/if}{/each}{#if zeige('betrag')}<td class="text-right whitespace-nowrap"
								><span class="endsumme">{formatEuro(summe)}</span></td
							>{/if}{#if zeige('offen')}<td class="text-right whitespace-nowrap"
								><span class="endsumme">{formatEuro(offen)}</span></td
							>{/if}</tr
					></tfoot
				>{/if}
		</table>
	</div>
</main>
