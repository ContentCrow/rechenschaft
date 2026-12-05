<script lang="ts">
	import { AUSGABEN_KATEGORIEN } from '#lib/domain/datev.js';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import BelegAuswahl from '#lib/components/BelegAuswahl.svelte';
	import {
		formatBetrag,
		formatEuro,
		nettoAusBruttoCent,
		parseBetragCent,
		parseProzentHs
	} from '#lib/domain/geld.js';
	import { heuteIso } from '#lib/domain/datum.js';
	import type { AusgabeVorschlag } from '#lib/domain/erechnung.js';

	type Werte = Record<string, unknown>;
	let {
		werte,
		fehler = {},
		gespeichert = false,
		neu = false,
		kleinunternehmer
	}: {
		werte: Werte;
		fehler?: Record<string, string | undefined>;
		gespeichert?: boolean;
		neu?: boolean;
		kleinunternehmer: boolean;
	} = $props();

	const feld = 'mt-1 w-full rounded-md border-stone-300 aria-invalid:border-red-500';
	const v = (k: string) => (werte[k] ?? '') as string;
	// Startwerte: das Formular wird bei neuen Daten per {#key} neu aufgebaut.
	const w0 = untrack(() => werte);
	let brutto = $state(
		w0.brutto !== undefined
			? String(w0.brutto)
			: w0.betragBruttoCent
				? formatBetrag(Number(w0.betragBruttoCent))
				: ''
	);
	let satz = $state(
		w0.steuersatz !== undefined
			? String(w0.steuersatz)
			: w0.steuersatzHundertstel !== undefined
				? String(Number(w0.steuersatzHundertstel) / 100).replace('.', ',')
				: '19'
	);
	let bezahlt = $state(
		w0.bezahlt !== undefined ? w0.bezahlt === 'on' : Boolean(w0.zahlungsdatum) || untrack(() => neu)
	);
	let empfaenger = $state(String(w0.empfaenger ?? ''));
	let beschreibung = $state(String(w0.beschreibung ?? ''));
	let belegdatum = $state(String(w0.belegdatum ?? '') || heuteIso());

	// E-Rechnung in einer gewählten Datei erkennen und Werte vorschlagen
	let erkannt = $state<{
		datei: string;
		profil: string;
		vorschlag: AusgabeVorschlag;
		uebernommen: boolean;
	} | null>(null);
	let eFehler = $state('');
	async function pruefeERechnung(datei: File) {
		const fd = new FormData();
		fd.set('datei', datei);
		try {
			const antwort = await fetch('/api/erechnung', { method: 'POST', body: fd });
			if (!antwort.ok) return;
			const r = await antwort.json();
			if (!r.erkannt) {
				if (r.fehler) eFehler = `${datei.name}: E-Rechnung nicht lesbar – ${r.fehler}`;
				return;
			}
			eFehler = '';
			erkannt = {
				datei: datei.name,
				profil: r.rechnung.profilName,
				vorschlag: r.vorschlag,
				uebernommen: false
			};
			// Neue, noch leere Ausgabe: gleich übernehmen
			if (neu && !empfaenger.trim() && !brutto.trim()) uebernehmen();
		} catch {
			// offline o. Ä. – dann eben ohne Vorschlag
		}
	}
	function uebernehmen() {
		if (!erkannt) return;
		const v = erkannt.vorschlag;
		if (v.empfaenger) empfaenger = v.empfaenger;
		if (v.beschreibung) beschreibung = v.beschreibung;
		if (v.belegdatum) belegdatum = v.belegdatum;
		if (v.brutto) brutto = v.brutto;
		if (v.steuersatz) satz = v.steuersatz;
		erkannt.uebernommen = true;
	}
	let senden = $state(false);
	let belegAuswahl: BelegAuswahl | undefined = $state();
	let belegAnzahl = $state(0);
	let belegBereitet = $state(false);
	const netto = $derived.by(() => {
		try {
			const b = parseBetragCent(brutto);
			const s = parseProzentHs(satz || '0');
			return { netto: nettoAusBruttoCent(b, s), steuer: b - nettoAusBruttoCent(b, s) };
		} catch {
			return null;
		}
	});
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
	{#if neu}
		<button
			type="button"
			onclick={() => belegAuswahl?.fotografieren()}
			class="hidden w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-4 text-base font-medium text-white pointer-coarse:flex"
			>📷 {belegAnzahl ? 'Weitere Seite fotografieren' : 'Beleg fotografieren'}</button
		>
		{#if belegBereitet}
			<p class="text-sm text-stone-500 pointer-coarse:block">Bereite Foto vor …</p>
		{:else if belegAnzahl}
			<p class="rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-900" role="status">
				✓ {belegAnzahl}
				{belegAnzahl === 1 ? 'Beleg' : 'Belege'} angehängt –
				<a href="#belege" class="underline">unten ansehen</a>
			</p>
		{/if}
	{/if}
	{#if erkannt}
		<div
			class="rounded-md border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
			role="status"
		>
			<p>
				<span class="font-medium">E-Rechnung erkannt</span> ({erkannt.profil}) in „{erkannt.datei}“:
				{erkannt.vorschlag.empfaenger || 'unbekannter Absender'}{erkannt.vorschlag.brutto
					? `, ${erkannt.vorschlag.brutto} €`
					: ''}.
				{#if erkannt.uebernommen}
					Werte übernommen – bitte prüfen.
				{:else}
					<button type="button" class="ml-1 font-medium underline" onclick={uebernehmen}
						>Werte übernehmen</button
					>
				{/if}
			</p>
			{#each erkannt.vorschlag.hinweise as h (h)}<p class="mt-1 text-amber-900">⚠ {h}</p>{/each}
		</div>
	{/if}
	{#if eFehler}<p class="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">{eFehler}</p>{/if}
	<section class="grid gap-4 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">
			Beleg
			{#if kleinunternehmer}<InfoTipp
					text="Als Kleinunternehmer kannst du keine Vorsteuer abziehen – für die EÜR zählt der Bruttobetrag. Den Steuersatz trotzdem angeben, wie er auf dem Beleg steht."
				/>{/if}
		</h2>
		<div class="space-y-4">
			<div class="grid grid-cols-[8rem_1fr] gap-3">
				<label class="block text-sm font-medium text-stone-700"
					>Beleg-Nr.<input
						name="nummer"
						value={v('nummer')}
						class={feld}
						aria-invalid={fehler.nummer ? 'true' : undefined}
					/>{@render fehlertext('nummer')}</label
				>
				<label class="block text-sm font-medium text-stone-700"
					>Zahlungsempfänger<input
						name="empfaenger"
						bind:value={empfaenger}
						class={feld}
						placeholder="z. B. Netcup GmbH"
						aria-invalid={fehler.empfaenger ? 'true' : undefined}
					/>{@render fehlertext('empfaenger')}</label
				>
			</div>
			<label class="block text-sm font-medium text-stone-700"
				>Beschreibung<input
					name="beschreibung"
					bind:value={beschreibung}
					class={feld}
					placeholder="z. B. Webhosting 12 Monate"
				/></label
			>
			<label class="block w-48 text-sm font-medium text-stone-700"
				>Belegdatum<input
					type="date"
					name="belegdatum"
					bind:value={belegdatum}
					class={feld}
					aria-invalid={fehler.belegdatum ? 'true' : undefined}
				/>{@render fehlertext('belegdatum')}</label
			>
		</div>
	</section>

	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Betrag</h2>
		<div class="space-y-3">
			<div class="grid grid-cols-2 gap-3">
				<label class="block text-sm font-medium text-stone-700"
					>Betrag brutto (€)<input
						name="brutto"
						bind:value={brutto}
						inputmode="decimal"
						class={feld}
						aria-invalid={fehler.brutto ? 'true' : undefined}
					/>{@render fehlertext('brutto')}</label
				>
				<label class="block text-sm font-medium text-stone-700"
					>enthaltene USt (%)<input
						name="steuersatz"
						bind:value={satz}
						list="steuersaetze"
						inputmode="decimal"
						class={feld}
						aria-invalid={fehler.steuersatz ? 'true' : undefined}
					/>{@render fehlertext('steuersatz')}</label
				>
				<datalist id="steuersaetze"
					><option value="19"></option><option value="7"></option><option value="0"
					></option></datalist
				>
			</div>
			{#if netto}
				<p class="text-sm text-stone-600">
					Netto {formatEuro(netto.netto)} · enthaltene USt {formatEuro(netto.steuer)}
				</p>
			{/if}
		</div>
	</section>

	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">
			Zahlung <InfoTipp text="Für die EÜR zählt das Zahlungsdatum, nicht das Belegdatum." />
		</h2>
		<div class="space-y-3">
			<label class="flex items-center gap-2 text-sm text-stone-700"
				><input
					type="checkbox"
					name="bezahlt"
					bind:checked={bezahlt}
					class="rounded border-stone-300"
				/> Bezahlt</label
			>
			{#if bezahlt}
				<label class="block w-48 text-sm font-medium text-stone-700"
					>Zahlungsdatum<input
						type="date"
						name="zahlungsdatum"
						value={v('zahlungsdatum') || heuteIso()}
						class={feld}
						aria-invalid={fehler.zahlungsdatum ? 'true' : undefined}
					/>{@render fehlertext('zahlungsdatum')}</label
				>
			{/if}
			<label class="block text-sm font-medium text-stone-700"
				>Art der Ausgabe <span class="font-normal text-stone-500">(Konto für den DATEV-Export)</span
				>
				<select name="kategorie" class={feld}>
					<option value="" selected={!v('kategorie')}>– keine Angabe (sonstige) –</option>
					{#each Object.entries(AUSGABEN_KATEGORIEN) as [k, kat] (k)}
						{#if k !== 'sonstige'}<option value={k} selected={v('kategorie') === k}
								>{kat.titel}</option
							>{/if}
					{/each}
				</select></label
			>
			<label class="block text-sm font-medium text-stone-700"
				>Bemerkung <span class="font-normal text-stone-500"
					>(z. B. Zahlungsart: N26, Kreditkarte)</span
				><input name="bemerkung" value={v('bemerkung')} class={feld} /></label
			>
		</div>
	</section>

	<section
		id="belege"
		class="grid scroll-mt-24 gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]"
	>
		<h2 class="ueberschrift-abschnitt">Belege</h2>
		<div>
			<BelegAuswahl
				bind:this={belegAuswahl}
				bind:anzahl={belegAnzahl}
				bind:beschaeftigt={belegBereitet}
				beiDatei={pruefeERechnung}
			/>
			{@render fehlertext('belege')}
		</div>
	</section>

	<div class="flex justify-end gap-3 border-t border-stone-200 pt-6">
		{#if neu}
			<button
				name="weiter"
				value="1"
				disabled={senden}
				class="rounded-full border border-stone-300 px-5 py-2 text-sm hover:border-stone-400 hover:bg-stone-100 disabled:opacity-50"
				>Speichern & weitere erfassen</button
			>
		{/if}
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
