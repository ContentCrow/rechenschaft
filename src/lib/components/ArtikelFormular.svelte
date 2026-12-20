<script lang="ts">
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { formatBetrag } from '#lib/domain/geld.js';

	type Werte = Record<string, unknown>;
	let {
		werte,
		fehler = {},
		gespeichert = false,
		einheiten,
		kleinunternehmer
	}: {
		werte: Werte;
		fehler?: Record<string, string | undefined>;
		gespeichert?: boolean;
		einheiten: { id: number; name: string }[];
		kleinunternehmer: boolean;
	} = $props();

	const feld = 'mt-1 w-full rounded-md border-stone-300 aria-invalid:border-red-500';
	const v = (k: string) => (werte[k] ?? '') as string;
	const preis = $derived(
		werte.preis !== undefined
			? String(werte.preis)
			: werte.preisNettoCent !== undefined
				? formatBetrag(Number(werte.preisNettoCent))
				: ''
	);
	const satz = $derived(
		werte.steuersatzHundertstel !== undefined
			? String(Number(werte.steuersatzHundertstel) / 100).replace('.', ',')
			: '19'
	);
</script>

{#snippet fehlertext(name: string)}
	{#if fehler[name]}<span class="mt-1 block text-xs text-red-600">{fehler[name]}</span>{/if}
{/snippet}

<form
	method="POST"
	action={aktion('speichern')}
	use:enhance
	class="mx-auto max-w-3xl space-y-8 rounded-lg bg-white p-8 shadow-sm"
>
	<section class="grid gap-4 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Bezeichnung</h2>
		<div class="space-y-4">
			<label class="block w-40 text-sm font-medium text-stone-700"
				>Artikel-Nr.<input
					name="nummer"
					value={v('nummer')}
					class={feld}
					aria-invalid={fehler.nummer ? 'true' : undefined}
				/>{@render fehlertext('nummer')}</label
			>
			<label class="block text-sm font-medium text-stone-700"
				>Bezeichnung<input
					name="bezeichnung"
					value={v('bezeichnung')}
					class={feld}
					aria-invalid={fehler.bezeichnung ? 'true' : undefined}
				/>{@render fehlertext('bezeichnung')}</label
			>
			<label class="block text-sm font-medium text-stone-700"
				>Beschreibung <span class="font-normal text-stone-500"
					>(erscheint unter der Bezeichnung auf der Rechnung)</span
				><textarea name="beschreibung" rows="4" class={feld}>{v('beschreibung')}</textarea></label
			>
		</div>
	</section>
	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">
			Preis
			{#if kleinunternehmer}<InfoTipp
					text="Als Kleinunternehmer stellst du keine Umsatzsteuer in Rechnung – der Preis ist der Rechnungsbetrag."
				/>{/if}
		</h2>
		<div class="grid grid-cols-2 gap-3">
			<label class="block text-sm font-medium text-stone-700"
				>{kleinunternehmer ? 'Preis' : 'Verkaufspreis (netto)'}<input
					name="preis"
					value={preis}
					inputmode="decimal"
					class={feld}
					aria-invalid={fehler.preis ? 'true' : undefined}
				/>{@render fehlertext('preis')}</label
			>
			<label class="block text-sm font-medium text-stone-700"
				>Einheit
				<select name="einheitId" class={feld}>
					<option value="">–</option>
					{#each einheiten as e (e.id)}<option
							value={e.id}
							selected={Number(werte.einheitId) === e.id}>{e.name}</option
						>{/each}
				</select>
			</label>
			{#if kleinunternehmer}
				<input type="hidden" name="steuersatz" value={satz} />
			{:else}
				<label class="block text-sm font-medium text-stone-700"
					>Umsatzsteuer (%)<input
						name="steuersatz"
						value={satz}
						inputmode="decimal"
						class={feld}
					/>{@render fehlertext('steuersatz')}</label
				>
			{/if}
		</div>
	</section>
	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Anmerkungen</h2>
		<div class="space-y-2">
			<textarea
				name="anmerkung"
				rows="2"
				aria-label="Anmerkungen"
				class="w-full rounded-md border-stone-300">{v('anmerkung')}</textarea
			>
			<label class="flex items-center gap-2 text-sm text-stone-600"
				><input
					type="checkbox"
					name="anmerkungAnzeigen"
					checked={Boolean(werte.anmerkungAnzeigen)}
					class="rounded border-stone-300"
				/>Anmerkung beim Einfügen in eine Rechnung anzeigen</label
			>
		</div>
	</section>
	<div class="border-t border-stone-200 pt-6">
		<div class="flex justify-end">
			<button class="rounded-full bg-teal-700 px-6 py-2 font-medium text-white hover:bg-teal-800"
				>Speichern</button
			>
		</div>
		{#if gespeichert}<Hinweis />{/if}
		{#if Object.values(fehler).some(Boolean)}<Hinweis
				art="fehler"
				text="Nicht gespeichert – bitte die markierten Felder prüfen."
			/>{/if}
	</div>
</form>
