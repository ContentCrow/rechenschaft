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

	const feld = 'mt-1 feld aria-invalid:border-rot';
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
	{#if fehler[name]}<span class="mt-1 block text-klein text-rot">{fehler[name]}</span>{/if}
{/snippet}

<form
	method="POST"
	action={aktion('speichern')}
	use:enhance
	class="mx-auto max-w-3xl space-y-6 blatt p-4 md:p-6"
>
	<section class="grid gap-4 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">Bezeichnung</h2>
		<div class="space-y-4">
			<label class="feld-label w-40"
				>Artikel-Nr.<input
					name="nummer"
					value={v('nummer')}
					class={feld}
					aria-invalid={fehler.nummer ? 'true' : undefined}
				/>{@render fehlertext('nummer')}</label
			>
			<label class="feld-label"
				>Bezeichnung<input
					name="bezeichnung"
					value={v('bezeichnung')}
					class={feld}
					aria-invalid={fehler.bezeichnung ? 'true' : undefined}
				/>{@render fehlertext('bezeichnung')}</label
			>
			<label class="feld-label"
				>Beschreibung <span class="font-normal text-leise"
					>(erscheint unter der Bezeichnung auf der Rechnung)</span
				><textarea name="beschreibung" rows="4" class={feld}>{v('beschreibung')}</textarea></label
			>
		</div>
	</section>
	<section class="grid gap-4 border-t border-linie pt-6 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">
			Preis
			{#if kleinunternehmer}<InfoTipp
					text="Als Kleinunternehmer stellst du keine Umsatzsteuer in Rechnung – der Preis ist der Rechnungsbetrag."
				/>{/if}
		</h2>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="feld-label"
				>{kleinunternehmer ? 'Preis' : 'Verkaufspreis (netto)'}<input
					name="preis"
					value={preis}
					inputmode="decimal"
					class="{feld} text-right tabular-nums"
					aria-invalid={fehler.preis ? 'true' : undefined}
				/>{@render fehlertext('preis')}</label
			>
			<label class="feld-label"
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
				<label class="feld-label"
					>Umsatzsteuer (%)<input
						name="steuersatz"
						value={satz}
						inputmode="decimal"
						class="{feld} text-right tabular-nums"
					/>{@render fehlertext('steuersatz')}</label
				>
			{/if}
		</div>
	</section>
	<section class="grid gap-4 border-t border-linie pt-6 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">Anmerkungen</h2>
		<div class="space-y-2">
			<textarea name="anmerkung" rows="2" aria-label="Anmerkungen" class="feld"
				>{v('anmerkung')}</textarea
			>
			<label class="flex items-center gap-2 text-sm text-leise"
				><input
					type="checkbox"
					name="anmerkungAnzeigen"
					checked={Boolean(werte.anmerkungAnzeigen)}
					class="rounded border-linie-stark"
				/>Anmerkung beim Einfügen in eine Rechnung anzeigen</label
			>
		</div>
	</section>
	<div class="border-t border-linie pt-6">
		<div class="flex justify-end">
			<button class="knopf-primaer">Artikel speichern</button>
		</div>
		{#if gespeichert}<Hinweis />{/if}
		{#if Object.values(fehler).some(Boolean)}<Hinweis
				art="fehler"
				text="Nicht gespeichert – bitte die markierten Felder prüfen."
			/>{/if}
	</div>
</form>
