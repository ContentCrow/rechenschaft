<script lang="ts">
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { formatNummer } from '#lib/domain/nummernkreis.js';
	import { heuteIso } from '#lib/domain/datum.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const titel = {
		rechnung: 'Rechnungen',
		kunde: 'Kunden',
		artikel: 'Artikel',
		ausgabe: 'Ausgaben (Beleg-Nr.)',
		angebot: 'Angebote'
	} as const;
	// Bearbeitbare Kopie für die Live-Vorschau (Startwert genügt)
	// svelte-ignore state_referenced_locally
	let entwurf = $state(Object.fromEntries(data.kreise.map((k) => [k.dokumenttyp, { ...k }])));
	const feld = 'mt-1 w-full rounded-md border-stone-300';
</script>

<svelte:head><title>Nummernkreise · Rechenschaft</title></svelte:head>

<div class="mx-auto max-w-3xl space-y-6">
	{#each data.kreise as k (k.id)}
		{@const e = entwurf[k.dokumenttyp]}
		<form
			method="POST"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
			class="space-y-4 rounded-lg bg-white p-6 shadow-sm"
		>
			<input type="hidden" name="dokumenttyp" value={k.dokumenttyp} />
			<div class="flex items-baseline justify-between">
				<h2 class="ueberschrift-abschnitt">{titel[k.dokumenttyp]}</h2>
				<p class="text-sm text-stone-500">
					Nächste Nummer: <span class="font-mono text-lg text-teal-800"
						>{formatNummer(e, e.naechsteNr, heuteIso())}</span
					>
				</p>
			</div>
			<div class="grid grid-cols-2 gap-3 md:grid-cols-6">
				<label class="block text-sm text-stone-700"
					>Präfix<input name="praefix" bind:value={e.praefix} class={feld} /></label
				>
				<label class="block text-sm text-stone-700"
					>Trenner<input name="trenner" bind:value={e.trenner} maxlength="3" class={feld} /></label
				>
				<label class="block text-sm text-stone-700"
					>Datum
					<select name="datumsformat" bind:value={e.datumsformat} class={feld}>
						<option value="keins">keins</option><option value="JJJJ">JJJJ</option><option value="JJ"
							>JJ</option
						><option value="JJJJMM">JJJJMM</option>
					</select>
				</label>
				<label class="block text-sm text-stone-700"
					>Stellen<input
						name="stellen"
						type="number"
						min="1"
						max="10"
						bind:value={e.stellen}
						class={feld}
					/></label
				>
				<label class="block text-sm text-stone-700"
					>Suffix<input name="suffix" bind:value={e.suffix} class={feld} /></label
				>
				<label class="block text-sm text-stone-700"
					>Nächste Nr.<input
						name="naechsteNr"
						type="number"
						min="1"
						bind:value={e.naechsteNr}
						class={feld}
					/></label
				>
			</div>
			<div class="flex items-center justify-between">
				<label class="flex items-center gap-2 text-sm text-stone-600"
					><input
						type="checkbox"
						name="jaehrlichZuruecksetzen"
						bind:checked={e.jaehrlichZuruecksetzen}
						class="rounded border-stone-300"
					/>Zähler jedes Jahr bei 1 beginnen</label
				>
				<button class="knopf-primaer">Speichern</button>
			</div>
			{#if form?.typ === k.dokumenttyp && 'fehler' in form}<Hinweis
					art="fehler"
					text={form.fehler}
				/>{/if}
			{#if form?.typ === k.dokumenttyp && 'gespeichert' in form}{#key form}<Hinweis />{/key}{/if}
			{#if k.dokumenttyp === 'rechnung'}
				<p class="text-xs text-stone-500">
					Rechnungsnummern werden erst beim Abschließen einer Rechnung vergeben – Entwürfe
					verbrauchen keine Nummer.{data.rechnungenVorhanden
						? ' Da bereits Rechnungen existieren, kann die nächste Nummer nicht mehr gesenkt werden.'
						: ''}
				</p>
			{/if}
		</form>
	{/each}
</div>
