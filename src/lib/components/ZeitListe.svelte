<script lang="ts">
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { formatDatum } from '#lib/domain/datum.js';
	import { formatDauer, zaehlendeMinuten } from '#lib/domain/zeit.js';

	type Z = {
		id: number;
		datum: string;
		beschreibung: string;
		minuten: number;
		abgerechnetMinuten: number | null;
		kundeId: number | null;
		kundeName: string;
	};
	let {
		zeiten,
		mitKunde = true,
		fehler = null
	}: {
		zeiten: Z[];
		mitKunde?: boolean;
		fehler?: { zeitId: number; text: string } | null;
	} = $props();
	let bearbeiten = $state<number | null>(null);

	const monate = $derived.by(() => {
		const gruppen: {
			schluessel: string;
			titel: string;
			liste: Z[];
			erfasst: number;
			zaehlend: number;
		}[] = [];
		for (const z of zeiten) {
			const schluessel = z.datum.slice(0, 7);
			let g = gruppen.at(-1);
			if (g?.schluessel !== schluessel) {
				g = {
					schluessel,
					titel: new Date(`${schluessel}-01T12:00:00`).toLocaleDateString('de-DE', {
						month: 'long',
						year: 'numeric'
					}),
					liste: [],
					erfasst: 0,
					zaehlend: 0
				};
				gruppen.push(g);
			}
			g.liste.push(z);
			g.erfasst += z.minuten;
			g.zaehlend += zaehlendeMinuten(z);
		}
		return gruppen;
	});
	const feld = 'h-9 rounded-md border-stone-300 text-sm';
</script>

{#each monate as m (m.schluessel)}
	<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
		<h3 class="flex flex-wrap items-baseline gap-x-3 text-lg font-semibold">
			{m.titel}
			<span class="ml-auto text-sm font-normal text-stone-600 tabular-nums"
				>Σ {formatDauer(m.erfasst)} erfasst{#if m.zaehlend !== m.erfasst}
					· {formatDauer(m.zaehlend)} abgerechnet{/if}</span
			>
		</h3>
		<ul class="mt-2 divide-y divide-stone-100 text-sm">
			{#each m.liste as z (z.id)}
				<li class="py-2">
					{#if bearbeiten === z.id}
						<form
							method="POST"
							action={aktion('zeitSpeichern')}
							use:enhance={() =>
								async ({ update, result }) => {
									await update({ reset: false });
									if (result.type === 'success') bearbeiten = null;
								}}
							class="flex flex-wrap items-center gap-2"
						>
							<input type="hidden" name="id" value={z.id} />
							<input type="hidden" name="kundeId" value={z.kundeId ?? ''} />
							<input
								type="date"
								name="datum"
								value={z.datum}
								required
								aria-label="Datum"
								class={feld}
							/>
							<input
								name="beschreibung"
								value={z.beschreibung}
								aria-label="Wofür"
								class="{feld} min-w-0 flex-1 basis-48"
							/>
							<input
								name="zeit"
								value={formatDauer(z.minuten)}
								required
								aria-label="Zeit"
								class="{feld} w-20 text-right tabular-nums"
							/>
							<input
								name="abgerechnet"
								value={formatDauer(z.abgerechnetMinuten)}
								aria-label="Abgerechnete Zeit"
								placeholder="= Zeit"
								class="{feld} w-20 text-right tabular-nums"
							/>
							<button class="rounded-full bg-teal-700 px-4 py-1.5 text-white">Speichern</button>
							<button type="button" class="text-stone-600" onclick={() => (bearbeiten = null)}
								>Abbrechen</button
							>
							{#if fehler && fehler.zeitId === z.id}<p class="w-full text-red-700">
									{fehler.text}
								</p>{/if}
						</form>
					{:else}
						<div class="flex items-baseline gap-3">
							<span class="w-20 shrink-0 text-stone-500 tabular-nums">{formatDatum(z.datum)}</span>
							<div class="min-w-0 flex-1">
								{#if mitKunde}<span class="font-medium">{z.kundeName || 'ohne Kunde'}</span
									>{#if z.beschreibung}<span class="text-stone-600"> – </span>{/if}{/if}<span
									class="text-stone-700">{z.beschreibung}</span
								>
							</div>
							<span class="whitespace-nowrap tabular-nums"
								>{formatDauer(
									z.minuten
								)}{#if z.abgerechnetMinuten !== null && z.abgerechnetMinuten !== z.minuten}<span
										class="ml-1 text-xs text-stone-500"
										title="abgerechnet">({formatDauer(z.abgerechnetMinuten)})</span
									>{/if}</span
							>
							<span class="flex shrink-0 gap-2 text-xs">
								<button
									type="button"
									class="text-teal-700 hover:underline"
									onclick={() => (bearbeiten = z.id)}>Bearbeiten</button
								>
								<form
									method="POST"
									action={aktion('zeitLoeschen')}
									use:enhance={mitBestaetigung('Eintrag löschen?')}
								>
									<input type="hidden" name="id" value={z.id} /><button
										class="flex size-7 items-center justify-center rounded-full bg-white text-xs text-stone-500 shadow-md ring-1 ring-stone-200 hover:text-red-700 hover:shadow-lg"
										aria-label="Eintrag löschen">✕</button
									>
								</form>
							</span>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{:else}
	<p class="rounded-lg bg-white p-6 text-center text-sm text-stone-500 shadow-sm">
		Noch keine Zeiten erfasst.
	</p>
{/each}
