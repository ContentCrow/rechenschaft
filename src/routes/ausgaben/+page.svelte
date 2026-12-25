<script lang="ts">
	import Status from '#lib/components/Status.svelte';
	import { resolve } from '$app/paths';
	import { mitQuery } from '#lib/domain/query.js';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import SpaltenStil from '#lib/components/SpaltenStil.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatEuro, formatProzent } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import { SvelteSet } from 'svelte/reactivity';
	import AuswahlAlle from '#lib/components/AuswahlAlle.svelte';
	import AuswahlZeile from '#lib/components/AuswahlZeile.svelte';
	import KachelKopf from '#lib/components/KachelKopf.svelte';
	import AuswahlLeiste from '#lib/components/AuswahlLeiste.svelte';
	import Suchfeld from '#lib/components/Suchfeld.svelte';
	import SortKopf from '#lib/components/SortKopf.svelte';
	import { page } from '$app/state';
	import { AUSGABE_SPALTEN, sortiere, sortierungAus } from '#lib/domain/listen.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const aus = $derived(page.data.ausgeblendeteSpalten?.ausgaben ?? []);
	const auswahl = new SvelteSet<number>();
	const sortiert = $derived.by(() => {
		const { sort, richtung } = sortierungAus(page.url.searchParams);
		return sortiere(data.ausgaben, AUSGABE_SPALTEN, sort, richtung);
	});
	const tabs = [
		['alle', 'Alle'],
		['offen', 'Offen'],
		['bezahlt', 'Bezahlt']
	] as const;
	const link = (status: string) =>
		resolve(`ausgaben${mitQuery(page.url.search, { status: status === 'alle' ? null : status })}`);
</script>

<svelte:head><title>Ausgaben · Rechenschaft</title></svelte:head>

<Kopfzeile titel="Ausgaben">
	{#snippet aktionen()}
		<a href={resolve('/ausgaben/neu')} class="knopf-primaer"
			><Icon name="plus" klasse="size-4" /><span>Ausgabe erfassen</span></a
		>
	{/snippet}
</Kopfzeile>

<main class="space-y-3 p-3 md:px-6 md:py-4">
	<div class="flex flex-wrap items-center gap-4">
		<nav class="flex flex-wrap gap-1" aria-label="Filter">
			{#each tabs as [wert, label] (wert)}
				<a
					href={link(wert)}
					class="filterpille"
					aria-current={data.filter === wert ? 'page' : undefined}>{label}</a
				>
			{/each}
		</nav>
		<form
			class="flex flex-wrap items-center gap-3"
			data-sveltekit-reset="false"
			data-sveltekit-replacestate
		>
			{#each [...page.url.searchParams.entries()].filter(([k]) => k !== 'jahr') as [k, v] (k)}<input
					type="hidden"
					name={k}
					value={v}
				/>{/each}
			<select
				name="jahr"
				aria-label="Jahr"
				class="feld w-auto pr-9"
				onchange={(e) => e.currentTarget.form?.requestSubmit()}
			>
				<option value="">Alle Jahre</option>
				{#each data.jahre as j (j)}<option value={j} selected={data.jahr === j}>{j}</option>{/each}
			</select>
		</form>
		<span class="text-sm text-leise">{data.ausgaben.length} Ausgaben</span>
		<Suchfeld platzhalter="Nr., Empfänger, Beschreibung, Bemerkung" />
	</div>

	<AuswahlLeiste
		{auswahl}
		ergebnis={form && 'sammel' in form ? (form.sammel ?? null) : null}
		aktionen={[
			{ wert: 'bezahlt', label: 'Heute bezahlt', erfolg: 'Ausgaben als bezahlt markiert' },
			{
				wert: 'loeschen',
				label: 'Löschen',
				gefahr: true,
				frage:
					'{n} Ausgaben samt Belegen endgültig löschen? Belege unterliegen der Aufbewahrungspflicht.',
				erfolg: 'Ausgaben gelöscht'
			}
		]}
	/>
	<KachelKopf
		{auswahl}
		ids={sortiert.map((a) => a.id)}
		spalten={[
			['nummer', 'Nr.'],
			['empfaenger', 'Empfänger'],
			['belegdatum', 'Belegdatum'],
			['zahlungsdatum', 'Zahlungsdatum'],
			['brutto', 'Brutto']
		]}
		zusatz="Σ {formatEuro(data.summe)}"
	/>
	<ul class="space-y-2 md:hidden" aria-label="Ausgaben">
		{#each sortiert as a (a.id)}
			<li class="flex items-start gap-3 blatt p-3">
				<AuswahlZeile {auswahl} id={a.id} name={a.nummer} />
				<a href={resolve(`ausgaben/${a.id}${data.query}`)} class="min-w-0 flex-1">
					<span class="flex items-start gap-2">
						<span class="min-w-0 flex-1 truncate font-medium"
							>{a.empfaenger || a.beschreibung || '–'}</span
						>
						<span class="font-medium whitespace-nowrap tabular-nums"
							>{formatEuro(a.betragBruttoCent)}</span
						>
					</span>
					{#if a.empfaenger && a.beschreibung}<span class="block truncate text-sm text-leise"
							>{a.beschreibung}</span
						>{/if}
					<span
						class="mt-0.5 flex flex-wrap items-center gap-x-3 text-klein text-leise tabular-nums"
					>
						<span>Nr. {a.nummer}</span>
						<span>{formatDatum(a.belegdatum)}</span>
						{#if a.zahlungsdatum}<span>bezahlt {formatDatum(a.zahlungsdatum)}</span>{:else}<Status
								text="Offen"
								status={['laeuft', 'ring']}
							/>{/if}
						{#if a.belege}<span class="ml-auto" title="{a.belege} Beleg(e)">📎 {a.belege}</span
							>{/if}
					</span>
				</a>
			</li>
		{:else}
			<li class="blatt p-6 text-center text-sm text-leise">
				Keine Ausgaben gefunden. <a
					href={resolve('/einstellungen/import')}
					class="text-teal-700 underline">Aus der EÜR-Tabelle importieren</a
				>?
			</li>
		{/each}
	</ul>
	<!-- relative: hält die nur vorgelesenen Beschriftungen im Scrollbereich der Tabelle -->
	<div class="relative hidden max-h-[70dvh] scroll-py-12 overflow-auto blatt md:block">
		<SpaltenStil tabelle="ausgaben" />
		<table class="kontotabelle" data-tabelle="ausgaben">
			<thead class="sticky top-0 z-10">
				<tr>
					<th class="w-10"><AuswahlAlle {auswahl} ids={sortiert.map((a) => a.id)} /></th>
					<SortKopf spalte="nummer" label="Nr." />
					<SortKopf spalte="empfaenger" label="Empfänger / Beschreibung" />
					<SortKopf spalte="belegdatum" label="Belegdatum" />
					<SortKopf spalte="zahlungsdatum" label="Zahlungsdatum" />
					<SortKopf spalte="bemerkung" label="Bemerkung" />
					<SortKopf spalte="ust" label="USt" rechts />
					<SortKopf spalte="brutto" label="Brutto" rechts />
					<th><span class="sr-only">Belege</span></th>
				</tr>
			</thead>
			<tbody>
				{#each sortiert as a (a.id)}
					<tr
						class="cursor-pointer focus-within:bg-teal-50 hover:bg-flaeche-2"
						onclick={() => (location.href = `/ausgaben/${a.id}${data.query}`)}
					>
						<td class="w-10"><AuswahlZeile {auswahl} id={a.id} name={a.nummer} /></td>
						<td>{a.nummer}</td>
						<td
							><a
								href={resolve(`ausgaben/${a.id}${data.query}`)}
								class="font-semibold hover:text-teal-800 hover:underline"
								>{a.empfaenger || a.beschreibung || '–'}</a
							>{#if a.empfaenger && a.beschreibung}<span class="block text-klein text-leise"
									>{a.beschreibung}</span
								>{/if}</td
						>
						<td class="whitespace-nowrap">{formatDatum(a.belegdatum)}</td>
						<td class="whitespace-nowrap"
							>{#if a.zahlungsdatum}{formatDatum(a.zahlungsdatum)}{:else}<Status
									text="Offen"
									status={['laeuft', 'ring']}
								/>{/if}</td
						>
						<td class="text-leise">{a.bemerkung}</td>
						<td class="text-right whitespace-nowrap text-leise"
							>{formatProzent(a.steuersatzHundertstel)}</td
						>
						<td class="text-right whitespace-nowrap">{formatEuro(a.betragBruttoCent)}</td>
						<td class="text-leise" title="{a.belege} Beleg(e)">{a.belege ? '📎' : ''}</td>
					</tr>
				{:else}
					<tr
						><td colspan="9" class="px-4 py-10 text-center text-leise"
							>Keine Ausgaben gefunden. <a
								href={resolve('/einstellungen/import')}
								class="text-teal-700 underline">Aus der EÜR-Tabelle importieren</a
							>?</td
						></tr
					>
				{/each}
			</tbody>
			{#if sortiert.length && !aus.includes('brutto')}<tfoot class="sticky bottom-0 bg-flaeche"
					><tr
						><td></td><td class="whitespace-nowrap">Summe</td><td></td><td></td><td></td><td
						></td><td></td><td class="text-right whitespace-nowrap"
							><span class="endsumme">{formatEuro(data.summe)}</span></td
						><td></td></tr
					></tfoot
				>{/if}
		</table>
	</div>
</main>
