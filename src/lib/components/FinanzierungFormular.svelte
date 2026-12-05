<script lang="ts">
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import BelegAuswahl from '#lib/components/BelegAuswahl.svelte';
	import { formatBetrag } from '#lib/domain/geld.js';
	import { heuteIso } from '#lib/domain/datum.js';
	import { FINANZIERUNGSARTEN, type FinanzierungsArt } from '#lib/domain/euer.js';

	type Werte = Record<string, unknown>;
	let {
		werte,
		fehler = {},
		gespeichert = false,
		neu = false
	}: {
		werte: Werte;
		fehler?: Record<string, string | undefined>;
		gespeichert?: boolean;
		neu?: boolean;
	} = $props();
	const feld = 'mt-1 w-full rounded-md border-stone-300 aria-invalid:border-red-500';
	const v = (k: string) => (werte[k] ?? '') as string;
	const betrag = $derived(
		werte.betrag !== undefined
			? String(werte.betrag)
			: werte.betragCent
				? formatBetrag(Number(werte.betragCent))
				: ''
	);
	let art = $state((untrack(() => werte.art) as FinanzierungsArt) || 'entnahme');
	let senden = $state(false);
	let belegAuswahl: BelegAuswahl | undefined = $state();
</script>

{#snippet fehlertext(name: string)}
	{#if fehler[name]}<span class="mt-1 block text-xs text-red-600">{fehler[name]}</span>{/if}
{/snippet}

<form
	method="POST"
	action={aktion('speichern')}
	enctype="multipart/form-data"
	use:enhance={() => {
		senden = true;
		return async ({ update }) => {
			await update({ reset: false });
			senden = false;
		};
	}}
	class="mx-auto max-w-3xl space-y-8 rounded-lg bg-white p-4 shadow-sm md:p-8"
>
	<section class="grid gap-4 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">
			Vorgang <InfoTipp
				text="Finanzierungen verändern den Gewinn nicht – sie erscheinen nur in der Cash-Flow-Rechnung der EÜR. Eine privat bezahlte Betriebsausgabe erfasst du als Ausgabe und als Privateinlage."
			/>
		</h2>
		<div class="space-y-4">
			<div class="grid gap-2 sm:grid-cols-2">
				{#each Object.entries(FINANZIERUNGSARTEN) as [wert, a] (wert)}
					<label
						class="flex gap-3 rounded-md border p-3 text-sm {art === wert
							? 'border-teal-600 bg-teal-50'
							: 'border-stone-200'}"
					>
						<input type="radio" name="art" value={wert} bind:group={art} class="mt-0.5" />
						<span
							><span class="font-medium">{a.titel}</span>
							<span class="text-stone-500">({a.vorzeichen > 0 ? '+' : '−'})</span><span
								class="block text-xs text-stone-500">{a.hilfe}</span
							></span
						>
					</label>
				{/each}
			</div>
			{@render fehlertext('art')}
			<div class="grid grid-cols-2 gap-3">
				<label class="block text-sm font-medium text-stone-700"
					>Datum<input
						type="date"
						name="datum"
						value={v('datum') || heuteIso()}
						class={feld}
						aria-invalid={fehler.datum ? 'true' : undefined}
					/>{@render fehlertext('datum')}</label
				>
				<label class="block text-sm font-medium text-stone-700"
					>Betrag (€)<input
						name="betrag"
						value={betrag}
						inputmode="decimal"
						class={feld}
						aria-invalid={fehler.betrag ? 'true' : undefined}
					/>{@render fehlertext('betrag')}</label
				>
			</div>
			<label class="block text-sm font-medium text-stone-700"
				>Beschreibung<input
					name="beschreibung"
					value={v('beschreibung')}
					class={feld}
					placeholder="z. B. Überweisung aufs Privatkonto"
				/></label
			>
		</div>
	</section>
	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Beleg</h2>
		<div>
			<BelegAuswahl bind:this={belegAuswahl} />
			{@render fehlertext('belege')}
		</div>
	</section>
	<div class="flex justify-end gap-3 border-t border-stone-200 pt-6">
		{#if neu}<button
				name="weiter"
				value="1"
				disabled={senden}
				class="rounded-full border border-stone-300 px-5 py-2 text-sm hover:border-stone-400 hover:bg-stone-100 disabled:opacity-50"
				>Speichern & weitere erfassen</button
			>{/if}
		<button
			disabled={senden}
			class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
			>{senden ? 'Speichere …' : 'Speichern'}</button
		>
	</div>
	{#if gespeichert}<Hinweis />{/if}
	{#if Object.keys(fehler).length}<Hinweis
			art="fehler"
			text="Bitte die markierten Felder prüfen."
		/>{/if}
</form>
