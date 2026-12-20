<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitQuery } from '#lib/domain/query.js';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import KundenAuswahl from '#lib/components/KundenAuswahl.svelte';
	import ZeitErfassung from '#lib/components/ZeitErfassung.svelte';
	import ZeitListe from '#lib/components/ZeitListe.svelte';
	import KontingentAnzeige from '#lib/components/KontingentAnzeige.svelte';
	import { formatDauer } from '#lib/domain/zeit.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const MONATE = [
		'Jan',
		'Feb',
		'Mär',
		'Apr',
		'Mai',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Okt',
		'Nov',
		'Dez'
	];
	const mit = (k: string, v: string | null) =>
		resolve(`zeiten${mitQuery(page.url.search, { [k]: v })}`);
	const fehler = $derived(
		form && 'bereich' in form && form.bereich === 'zeit' && 'fehler' in form
			? { zeitId: Number(form.zeitId ?? 0), text: String(form.fehler) }
			: null
	);
	const summeMonat = (m: number) => data.uebersicht.reduce((s, z) => s + z.monate[m], 0);
</script>

<svelte:head><title>Zeiterfassung · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Zeiterfassung" kurz="Zeiten" />

<main class="mx-auto max-w-6xl space-y-4 p-3 md:p-6">
	<div class="flex flex-wrap items-center gap-3 text-sm">
		<div class="w-full sm:w-72">
			{#key data.kundeId}
				<KundenAuswahl
					kunden={data.kunden}
					wert={data.kundeId}
					beschriftung="Nach Kunde filtern"
					beiWahl={(id) =>
						goto(mit('kunde', id ? String(id) : null), { replace: true, reset: false })}
				/>
			{/key}
		</div>
		<select
			class="h-10 rounded-md border-stone-300 text-sm"
			aria-label="Jahr"
			value={data.jahr}
			onchange={(e) => goto(mit('jahr', e.currentTarget.value), { replace: true, reset: false })}
		>
			{#each data.jahre as j (j)}<option value={j}>{j}</option>{/each}
		</select>
		{#if data.kundeId}<a
				href={resolve(`kunden/${data.kundeId}?tab=zeiten`)}
				class="text-teal-700 hover:underline">Zum Kunden</a
			>{/if}
	</div>

	{#key data.kundeId}
		<ZeitErfassung
			kunden={data.kunden}
			vorbelegt={data.kundeId}
			fehler={fehler && fehler.zeitId === 0 ? fehler.text : null}
		/>
	{/key}

	{#if data.kontingente.length}
		<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
			<h2 class="ueberschrift-abschnitt">Aktueller Abrechnungszeitraum</h2>
			<ul class="mt-3 space-y-3">
				{#each data.kontingente as k (k.kundeId)}
					<li>
						<a
							href={mit('kunde', String(k.kundeId))}
							class="text-sm font-medium text-teal-700 hover:underline">{k.kundeName}</a
						>{#if !k.gewerblich}<span class="ml-2 text-xs text-amber-800">nicht gewerblich</span
							>{/if}
						<KontingentAnzeige stand={k} />
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if data.uebersicht.length}
		<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
			<h2 class="ueberschrift-abschnitt">
				Monatsübersicht {data.jahr}
				<InfoTipp text="Abgerechnete Zeit, sonst erfasste Zeit (Std.)." />
			</h2>
			<div class="mt-3 overflow-x-auto">
				<table class="w-full text-sm whitespace-nowrap tabular-nums">
					<thead class="text-stone-500">
						<tr>
							<th class="py-1 pr-3 text-left font-medium">Kunde</th>
							{#each MONATE as m (m)}<th class="px-1.5 py-1 text-right font-medium">{m}</th>{/each}
							<th class="py-1 pl-3 text-right font-medium">Σ</th>
						</tr>
					</thead>
					<tbody>
						{#each data.uebersicht as z (z.kundeId ?? 0)}
							<tr class="border-t border-stone-100">
								<td class="max-w-56 truncate py-1 pr-3">
									{#if z.kundeId}<a href={mit('kunde', String(z.kundeId))} class="hover:underline"
											>{z.kundeName}</a
										>{:else}{z.kundeName}{/if}
								</td>
								{#each z.monate as m, i (i)}<td
										class="px-1.5 py-1 text-right {m ? '' : 'text-stone-300'}"
										>{m ? formatDauer(m) : '–'}</td
									>{/each}
								<td class="py-1 pl-3 text-right font-semibold">{formatDauer(z.summe)}</td>
							</tr>
						{/each}
						{#if data.uebersicht.length > 1}
							<tr class="border-t-2 border-stone-300 font-semibold">
								<td class="py-1 pr-3">Summe</td>
								{#each MONATE, i}<td class="px-1.5 py-1 text-right"
										>{summeMonat(i) ? formatDauer(summeMonat(i)) : '–'}</td
									>{/each}
								<td class="py-1 pl-3 text-right"
									>{formatDauer(data.uebersicht.reduce((s, z) => s + z.summe, 0))}</td
								>
							</tr>
						{/if}
					</tbody>
				</table>
			</div>
		</section>
	{/if}

	<ZeitListe zeiten={data.zeiten} mitKunde={!data.kundeId} {fehler} />
</main>
