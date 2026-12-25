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
	const feld = 'mt-1 feld';
</script>

<svelte:head><title>Nummernkreise · Rechenschaft</title></svelte:head>

<div class="max-w-3xl space-y-6">
	{#each data.kreise as k (k.id)}
		{@const e = entwurf[k.dokumenttyp]}
		<form
			method="POST"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
			class="space-y-4 blatt p-4 md:p-6"
		>
			<input type="hidden" name="dokumenttyp" value={k.dokumenttyp} />
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2 class="ueberschrift-abschnitt">{titel[k.dokumenttyp]}</h2>
				<p class="text-sm text-leise">
					Nächste Nummer: <span class="font-mono text-lg text-teal-800"
						>{formatNummer(e, e.naechsteNr, heuteIso())}</span
					>
				</p>
			</div>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
				<label class="feld-label"
					>Präfix<input name="praefix" bind:value={e.praefix} class={feld} /></label
				>
				<label class="feld-label"
					>Trenner<input name="trenner" bind:value={e.trenner} maxlength="3" class={feld} /></label
				>
				<label class="feld-label"
					>Datum
					<select name="datumsformat" bind:value={e.datumsformat} class="{feld} pr-8">
						<option value="keins">keins</option><option value="JJJJ">JJJJ</option><option value="JJ"
							>JJ</option
						><option value="JJJJMM">JJJJMM</option>
					</select>
				</label>
				<label class="feld-label"
					>Stellen<input
						name="stellen"
						type="number"
						min="1"
						max="10"
						bind:value={e.stellen}
						class={feld}
					/></label
				>
				<label class="feld-label"
					>Suffix<input name="suffix" bind:value={e.suffix} class={feld} /></label
				>
				<label class="feld-label"
					>Nächste Nr.<input
						name="naechsteNr"
						type="number"
						min="1"
						bind:value={e.naechsteNr}
						class={feld}
					/></label
				>
			</div>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<label class="flex flex-wrap items-center gap-2 text-sm text-leise"
					><input
						type="checkbox"
						name="jaehrlichZuruecksetzen"
						bind:checked={e.jaehrlichZuruecksetzen}
						class="rounded border-linie-stark"
					/>Zähler jedes Jahr bei 1 beginnen</label
				>
				<button class={k.dokumenttyp === 'rechnung' ? 'knopf-primaer' : 'knopf-sekundaer'}
					>Nummernkreis speichern</button
				>
			</div>
			{#if form?.typ === k.dokumenttyp && 'fehler' in form}<Hinweis
					art="fehler"
					text={form.fehler}
				/>{/if}
			{#if form?.typ === k.dokumenttyp && 'gespeichert' in form}{#key form}<Hinweis />{/key}{/if}
			{#if k.dokumenttyp === 'rechnung'}
				<p class="text-klein text-leise">
					Rechnungsnummern werden erst beim Abschließen einer Rechnung vergeben – Entwürfe
					verbrauchen keine Nummer.{data.rechnungenVorhanden
						? ' Da bereits Rechnungen existieren, kann die nächste Nummer nicht mehr gesenkt werden.'
						: ''}
				</p>
			{/if}
		</form>
	{/each}
</div>
