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
	const feld = 'feld w-auto';
</script>

{#each monate as m (m.schluessel)}
	<section class="min-w-0">
		<h3 class="flex flex-wrap items-baseline gap-x-3 ueberschrift-teil">
			{m.titel}
			<span class="ml-auto text-sm font-normal text-leise tabular-nums"
				>Σ {formatDauer(m.erfasst)} erfasst{#if m.zaehlend !== m.erfasst}
					· {formatDauer(m.zaehlend)} abgerechnet{/if}</span
			>
		</h3>
		<div class="mt-2 overflow-x-auto blatt">
			<table class="kontotabelle max-lg:block">
				<thead class="max-lg:sr-only"
					><tr
						><th>Datum</th><th>{mitKunde ? 'Kunde und Tätigkeit' : 'Tätigkeit'}</th><th
							class="text-right">Zeit (Std.)</th
						><th class="text-right">Abgerechnet</th><th class="text-right">Aktionen</th></tr
					></thead
				>
				<tbody class="max-lg:block">
					{#each m.liste as z (z.id)}
						<tr
							class="hover:bg-flaeche-2 max-lg:flex max-lg:flex-wrap max-lg:items-center max-lg:border-b max-lg:border-linie max-lg:py-2 max-lg:*:h-auto! max-lg:*:border-none! max-lg:last:border-b-0"
						>
							{#if bearbeiten === z.id}<td colspan="5" class="py-2">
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
										<button class="knopf-sekundaer">Zeit speichern</button>
										<button
											type="button"
											class="knopf-sekundaer"
											onclick={() => (bearbeiten = null)}>Abbrechen</button
										>
										{#if fehler && fehler.zeitId === z.id}<p class="w-full text-rot">
												{fehler.text}
											</p>{/if}
									</form></td
								>{:else}
								<td class="whitespace-nowrap text-leise">{formatDatum(z.datum)}</td><td
									class="wrap-anywhere max-lg:w-full"
								>
									{#if mitKunde}<span class="font-medium">{z.kundeName || 'ohne Kunde'}</span
										>{#if z.beschreibung}<span class="mx-1 text-leise">–</span>{/if}{/if}<span
										class="text-stone-700">{z.beschreibung}</span
									>
								</td>
								<td class="text-right whitespace-nowrap"
									><span class="mr-1 text-hinweis lg:hidden">Zeit</span>{formatDauer(z.minuten)}</td
								>
								<td class="text-right whitespace-nowrap"
									>{#if z.abgerechnetMinuten !== null && z.abgerechnetMinuten !== z.minuten}<span
											class="mr-1 text-hinweis lg:hidden">Abgerechnet</span
										>{formatDauer(z.abgerechnetMinuten)}{:else}<span class="max-lg:hidden"
											>{formatDauer(z.minuten)}</span
										>{/if}</td
								>
								<td class="max-lg:ml-auto"
									><div class="flex items-center justify-end gap-3 text-klein">
										<button
											type="button"
											class="text-teal-800 hover:underline"
											onclick={() => (bearbeiten = z.id)}>Bearbeiten</button
										>
										<form
											method="POST"
											action={aktion('zeitLoeschen')}
											use:enhance={mitBestaetigung('Eintrag löschen?')}
										>
											<input type="hidden" name="id" value={z.id} /><button
												class="knopf-symbol size-7 text-klein hover:border-rot hover:bg-rot-hell hover:text-rot"
												aria-label="Eintrag löschen">✕</button
											>
										</form>
									</div></td
								>{/if}</tr
						>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{:else}
	<p class="blatt p-6 text-center text-sm text-leise">Noch keine Zeiten erfasst.</p>
{/each}
