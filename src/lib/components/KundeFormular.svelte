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
	const feld = 'mt-1 feld aria-invalid:border-rot';
	const v = (k: string) => (werte[k] ?? '') as string;
	const rabatt = $derived(
		werte.rabattHundertstel
			? String(Number(werte.rabattHundertstel) / 100).replace('.', ',')
			: ((werte.rabatt as string) ?? '')
	);
</script>

{#snippet eingabe(name: string, label: string, art = 'text', klasse = '')}
	<label class="feld-label {klasse}">
		{label}
		<input
			{name}
			type={art}
			value={v(name)}
			class={feld}
			aria-invalid={fehler[name] ? 'true' : undefined}
		/>
		{#if fehler[name]}<span class="mt-1 block text-klein text-rot">{fehler[name]}</span>{/if}
	</label>
{/snippet}

<form
	method="POST"
	action={aktion('speichern')}
	use:enhance
	class="mx-auto max-w-3xl space-y-6 blatt p-4 md:p-6"
>
	<section class="grid gap-4 2xl:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">Details</h2>
		<div class="space-y-4">
			<div class="flex flex-wrap items-end justify-between gap-4">
				<div class="umschalter" role="radiogroup" aria-label="Kundentyp">
					{#each [['firma', 'Firma'], ['privat', 'Privat']] as [wert, label] (wert)}
						<label
							class="cursor-pointer focus-within:ring-2 focus-within:ring-teal-700"
							aria-current={typ === wert ? 'true' : undefined}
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
			<div class="grid gap-3 sm:grid-cols-2" class:hidden={typ !== 'privat'}>
				{@render eingabe('anrede', 'Anrede')}
				{@render eingabe('titel', 'Titel')}
				{@render eingabe('vorname', 'Vorname')}
				{@render eingabe('nachname', 'Nachname')}
			</div>
			{@render eingabe('strasse', 'Straße & Hausnummer')}
			<div class="grid gap-3 sm:grid-cols-[6rem_minmax(0,1fr)_5rem]">
				{@render eingabe('plz', 'PLZ')}
				{@render eingabe('ort', 'Ort')}
				{@render eingabe('land', 'Land')}
			</div>
		</div>
	</section>

	<section class="grid gap-4 border-t border-linie pt-6 2xl:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">Kommunikation</h2>
		<div class="grid gap-3 sm:grid-cols-2">
			{@render eingabe('email', 'E-Mail', 'email')}
			{@render eingabe('website', 'Website')}
			{@render eingabe('telefon', 'Telefon', 'tel')}
			{@render eingabe('mobil', 'Mobil', 'tel')}
			{@render eingabe('telefon2', 'Telefon 2', 'tel')}
			{@render eingabe('fax', 'Fax', 'tel')}
		</div>
	</section>

	<section class="grid gap-4 border-t border-linie pt-6 2xl:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">Konditionen</h2>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="feld-label">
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
			<label class="feld-label">
				Rabatt auf Listenpreise (%)
				<input
					name="rabatt"
					value={rabatt}
					inputmode="decimal"
					class="{feld} text-right tabular-nums"
					aria-invalid={fehler.rabatt ? 'true' : undefined}
				/>
				{#if fehler.rabatt}<span class="mt-1 block text-klein text-rot">{fehler.rabatt}</span>{/if}
			</label>
			{@render eingabe('ustIdnr', 'USt-IdNr. (optional)', 'text', 'sm:col-span-2')}
		</div>
	</section>

	<section class="grid gap-4 border-t border-linie pt-6 2xl:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-teil">Anmerkungen</h2>
		<div class="space-y-2">
			<textarea name="anmerkung" rows="3" aria-label="Anmerkungen" class="feld"
				>{v('anmerkung')}</textarea
			>
			<label class="flex items-center gap-2 text-sm text-leise">
				<input
					type="checkbox"
					name="anmerkungAnzeigen"
					checked={Boolean(werte.anmerkungAnzeigen)}
					class="rounded border-linie-stark"
				/>
				Anmerkung beim Erstellen neuer Rechnungen anzeigen
			</label>
		</div>
	</section>

	<div class="border-t border-linie pt-6">
		<div class="flex justify-end">
			<button class="knopf-primaer">Kunde speichern</button>
		</div>
		{#if gespeichert}<Hinweis />{/if}
		{#if Object.values(fehler).some(Boolean)}<Hinweis
				art="fehler"
				text="Nicht gespeichert – bitte die markierten Felder prüfen."
			/>{/if}
	</div>
</form>
