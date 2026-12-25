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
	const feld = 'mt-1 feld aria-invalid:border-rot';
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
	{#if fehler[name]}<span class="mt-1 block text-klein text-rot">{fehler[name]}</span>{/if}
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
	class="mx-auto max-w-3xl space-y-6 blatt p-4 md:p-6"
>
	<section class="grid gap-4 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">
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
							: 'border-linie'}"
					>
						<input
							type="radio"
							name="art"
							value={wert}
							bind:group={art}
							class="mt-0.5 border-linie-stark"
						/>
						<span
							><span class="font-medium">{a.titel}</span>
							<span class="text-leise">({a.vorzeichen > 0 ? '+' : '−'})</span><span
								class="block text-klein text-leise">{a.hilfe}</span
							></span
						>
					</label>
				{/each}
			</div>
			{@render fehlertext('art')}
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="feld-label"
					>Datum<input
						type="date"
						name="datum"
						value={v('datum') || heuteIso()}
						class={feld}
						aria-invalid={fehler.datum ? 'true' : undefined}
					/>{@render fehlertext('datum')}</label
				>
				<label class="feld-label"
					>Betrag (€)<input
						name="betrag"
						value={betrag}
						inputmode="decimal"
						class="{feld} text-right tabular-nums"
						aria-invalid={fehler.betrag ? 'true' : undefined}
					/>{@render fehlertext('betrag')}</label
				>
			</div>
			<label class="feld-label"
				>Beschreibung<input
					name="beschreibung"
					value={v('beschreibung')}
					class={feld}
					placeholder="z. B. Überweisung aufs Privatkonto"
				/></label
			>
		</div>
	</section>
	<section class="grid gap-4 border-t border-linie pt-6 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">Beleg</h2>
		<div>
			<BelegAuswahl bind:this={belegAuswahl} />
			{@render fehlertext('belege')}
		</div>
	</section>
	<div class="flex flex-wrap justify-end gap-3 border-t border-linie pt-6">
		{#if neu}<button name="weiter" value="1" disabled={senden} class="knopf-sekundaer"
				>Speichern & weitere erfassen</button
			>{/if}
		<button disabled={senden} class="knopf-primaer"
			>{senden ? 'Speichere …' : 'Finanzierung speichern'}</button
		>
	</div>
	{#if gespeichert}<Hinweis />{/if}
	{#if Object.keys(fehler).length}<Hinweis
			art="fehler"
			text="Bitte die markierten Felder prüfen."
		/>{/if}
</form>
