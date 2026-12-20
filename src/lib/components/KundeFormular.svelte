<script lang="ts">
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';

	type Werte = Record<string, unknown>;
	let {
		werte,
		fehler = {},
		gespeichert = false,
		zahlungsbedingungen
	}: {
		werte: Werte;
		fehler?: Record<string, string | undefined>;
		gespeichert?: boolean;
		zahlungsbedingungen: { id: number; name: string }[];
	} = $props();

	// Formular wird per {#key} neu erzeugt, daher reicht der Startwert.
	// svelte-ignore state_referenced_locally
	let typ = $state(String(werte.typ ?? 'firma'));
	const feld = 'mt-1 w-full rounded-md border-stone-300 aria-invalid:border-red-500';
	const v = (k: string) => (werte[k] ?? '') as string;
	const rabatt = $derived(
		werte.rabattHundertstel
			? String(Number(werte.rabattHundertstel) / 100).replace('.', ',')
			: ((werte.rabatt as string) ?? '')
	);
</script>

{#snippet eingabe(name: string, label: string, art = 'text', klasse = '')}
	<label class="block text-sm font-medium text-stone-700 {klasse}">
		{label}
		<input
			{name}
			type={art}
			value={v(name)}
			class={feld}
			aria-invalid={fehler[name] ? 'true' : undefined}
		/>
		{#if fehler[name]}<span class="mt-1 block text-xs text-red-600">{fehler[name]}</span>{/if}
	</label>
{/snippet}

<form
	method="POST"
	action={aktion('speichern')}
	use:enhance
	class="mx-auto max-w-3xl space-y-8 rounded-lg bg-white p-8 shadow-sm"
>
	<section class="grid gap-4 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Details</h2>
		<div class="space-y-4">
			<div class="flex flex-wrap items-end justify-between gap-4">
				<div
					class="inline-flex rounded-full border border-stone-300 p-1 text-sm"
					role="radiogroup"
					aria-label="Kundentyp"
				>
					{#each [['firma', 'Firma'], ['privat', 'Privat']] as [wert, label] (wert)}
						<label
							class="cursor-pointer rounded-full px-4 py-1 {typ === wert
								? 'bg-teal-700 text-white'
								: 'text-stone-600'}"
						>
							<input type="radio" name="typ" value={wert} bind:group={typ} class="sr-only" />{label}
						</label>
					{/each}
				</div>
				{@render eingabe('nummer', 'Kunden-Nr.', 'text', 'w-40')}
			</div>
			<!-- Beide Varianten bleiben im DOM (nur ausgeblendet), damit Eingaben vor/ohne JavaScript nicht verloren gehen. -->
			<div class="space-y-4" class:hidden={typ !== 'firma'}>
				{@render eingabe('firmenname', 'Firmenname')}
				{@render eingabe('namenszusatz', 'Namenszusatz / Ansprechpartner')}
			</div>
			<div class="grid grid-cols-2 gap-3" class:hidden={typ !== 'privat'}>
				{@render eingabe('anrede', 'Anrede')}
				{@render eingabe('titel', 'Titel')}
				{@render eingabe('vorname', 'Vorname')}
				{@render eingabe('nachname', 'Nachname')}
			</div>
			{@render eingabe('strasse', 'Straße & Hausnummer')}
			<div class="grid grid-cols-[8rem_1fr_6rem] gap-3">
				{@render eingabe('plz', 'PLZ')}
				{@render eingabe('ort', 'Ort')}
				{@render eingabe('land', 'Land')}
			</div>
		</div>
	</section>

	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Kommunikation</h2>
		<div class="grid grid-cols-2 gap-3">
			{@render eingabe('email', 'E-Mail', 'email')}
			{@render eingabe('website', 'Website')}
			{@render eingabe('telefon', 'Telefon', 'tel')}
			{@render eingabe('mobil', 'Mobil', 'tel')}
			{@render eingabe('telefon2', 'Telefon 2', 'tel')}
			{@render eingabe('fax', 'Fax', 'tel')}
		</div>
	</section>

	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Konditionen</h2>
		<div class="grid grid-cols-2 gap-3">
			<label class="block text-sm font-medium text-stone-700">
				Zahlungsbedingung
				<select name="zahlungsbedingungId" class={feld}>
					<option value="">Standard</option>
					{#each zahlungsbedingungen as z (z.id)}
						<option value={z.id} selected={Number(werte.zahlungsbedingungId) === z.id}
							>{z.name}</option
						>
					{/each}
				</select>
			</label>
			<label class="block text-sm font-medium text-stone-700">
				Rabatt auf Listenpreise (%)
				<input
					name="rabatt"
					value={rabatt}
					inputmode="decimal"
					class={feld}
					aria-invalid={fehler.rabatt ? 'true' : undefined}
				/>
				{#if fehler.rabatt}<span class="mt-1 block text-xs text-red-600">{fehler.rabatt}</span>{/if}
			</label>
			{@render eingabe('ustIdnr', 'USt-IdNr. (optional)', 'text', 'col-span-2')}
		</div>
	</section>

	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Anmerkungen</h2>
		<div class="space-y-2">
			<textarea
				name="anmerkung"
				rows="3"
				aria-label="Anmerkungen"
				class="w-full rounded-md border-stone-300">{v('anmerkung')}</textarea
			>
			<label class="flex items-center gap-2 text-sm text-stone-600">
				<input
					type="checkbox"
					name="anmerkungAnzeigen"
					checked={Boolean(werte.anmerkungAnzeigen)}
					class="rounded border-stone-300"
				/>
				Anmerkung beim Erstellen neuer Rechnungen anzeigen
			</label>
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
