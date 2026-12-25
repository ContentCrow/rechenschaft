<script lang="ts">
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { heuteIso } from '#lib/domain/datum.js';
	import KundenAuswahl from '#lib/components/KundenAuswahl.svelte';

	/** Schnellerfassung einer Zeit (Datum, Kunde, wofür, Zeit, abgerechnete Zeit). */
	let {
		sekundaer = false,
		kunden = [],
		kundeId = null,
		vorbelegt = null,
		fehler = null,
		titel = 'Zeit erfassen'
	}: {
		sekundaer?: boolean;
		kunden?: { id: number; name: string; nummer: string }[];
		/** Fester Kunde (Kundenansicht); null = im Formular wählen. */
		kundeId?: number | null;
		/** Vorauswahl, wenn kein fester Kunde (z. B. aktueller Filter). */
		vorbelegt?: number | null;
		fehler?: string | null;
		titel?: string;
	} = $props();

	let datum = $state(heuteIso());
	let kunde = $state<number | null>(untrack(() => vorbelegt));
	let beschreibung = $state('');
	let zeit = $state('');
	let abgerechnet = $state('');
	let gespeichert = $state(false);
	const feld = 'mt-1 feld';
	const label = 'feld-label';
</script>

<form
	method="POST"
	action={aktion('zeitSpeichern')}
	use:enhance={() =>
		async ({ update, result }) => {
			await update({ reset: false });
			if (result.type === 'success') {
				// Datum und Kunde bleiben für die nächste Zeile stehen
				beschreibung = '';
				zeit = '';
				abgerechnet = '';
				gespeichert = true;
				setTimeout(() => (gespeichert = false), 2500);
			}
		}}
	class="blatt p-4 md:p-5"
>
	<h2 class="ueberschrift-teil">
		{titel}
		<InfoTipp
			text="Zeit als 1:30 oder 1,5 eingeben. „Abgerechnet“ leer lassen, wenn es dieselbe Zeit ist."
		/>
	</h2>
	<!-- Zeile 1: Datum, Kunde, Zeiten · Zeile 2: Wofür (zweizeilig) und Knopf -->
	<div
		class="mt-3 grid gap-3 sm:grid-cols-2 {kundeId === null
			? 'lg:grid-cols-[9.5rem_minmax(0,1fr)_7rem_7rem]'
			: 'lg:grid-cols-[9.5rem_7rem_7rem]'} lg:items-end"
	>
		<label class={label}
			>Datum<input type="date" name="datum" bind:value={datum} required class={feld} /></label
		>
		{#if kundeId === null}
			<div class={label}>
				Kunde
				<div class="mt-1">
					<KundenAuswahl {kunden} bind:wert={kunde} name="kundeId" leerText="ohne Kunde" />
				</div>
			</div>
		{:else}
			<input type="hidden" name="kundeId" value={kundeId} />
		{/if}
		<label class={label}
			>Zeit<input
				name="zeit"
				bind:value={zeit}
				required
				placeholder="1:30"
				inputmode="decimal"
				class="{feld} text-right tabular-nums"
			/></label
		>
		<label class={label}
			>Abgerechnet<input
				name="abgerechnet"
				bind:value={abgerechnet}
				placeholder={zeit || '= Zeit'}
				inputmode="decimal"
				title="Leer = wie erfasste Zeit"
				class="{feld} text-right tabular-nums"
			/></label
		>
	</div>
	<div class="mt-3 flex flex-wrap items-end gap-3">
		<label class="{label} min-w-0 flex-1 basis-64"
			>Wofür?<textarea
				name="beschreibung"
				bind:value={beschreibung}
				rows="2"
				placeholder="z. B. Treffen vor Ort: 10–12:15, Feedback zum Konzept"
				class="mt-1 feld"></textarea></label
		>
		<button class="max-sm:w-full {sekundaer ? 'knopf-sekundaer' : 'knopf-primaer'}"
			>Zeit erfassen</button
		>
	</div>
	<p class="mt-2 text-klein text-leise" role="status">
		{#if fehler}<span class="text-rot">{fehler}</span>{:else if gespeichert}<span
				class="text-stein-text">✓ Gespeichert.</span
			>{/if}
	</p>
</form>
