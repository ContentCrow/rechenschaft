<script lang="ts">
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
	import {
		afaPlan,
		empfohleneMethode,
		METHODEN,
		zulaessigeMethoden,
		type AfaMethode
	} from '#lib/domain/afa.js';

	type Werte = Record<string, unknown>;
	let {
		werte,
		fehler = {},
		gespeichert = false,
		kleinunternehmer
	}: {
		werte: Werte;
		fehler?: Record<string, string | undefined>;
		gespeichert?: boolean;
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
	let datum = $state(v('anschaffungsdatum') || heuteIso());
	let methode = $state<AfaMethode | ''>((w0.methode as AfaMethode) ?? '');
	let nd = $state(String(w0.nutzungsdauer ?? w0.nutzungsdauerJahre ?? 3));
	let senden = $state(false);
	let belegAuswahl: BelegAuswahl | undefined = $state();

	const betraege = $derived.by(() => {
		try {
			const b = parseBetragCent(brutto);
			const n = nettoAusBruttoCent(b, parseProzentHs(satz || '0'));
			return { brutto: b, netto: n, ak: kleinunternehmer ? b : n };
		} catch {
			return null;
		}
	});
	const erlaubt = $derived(
		betraege ? zulaessigeMethoden(betraege.netto) : (Object.keys(METHODEN) as AfaMethode[])
	);
	const empfohlen = $derived(betraege ? empfohleneMethode(betraege.netto) : null);
	$effect(() => {
		if (betraege && (!methode || !erlaubt.includes(methode))) methode = empfohlen!;
	});
	const plan = $derived.by(() => {
		if (!betraege || !methode || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) return [];
		const jahre = Number(nd);
		if (methode === 'linear' && !(jahre >= 1)) return [];
		return afaPlan({
			anschaffungsdatum: datum,
			anschaffungskostenCent: betraege.ak,
			methode,
			nutzungsdauerJahre: jahre || 1
		});
	});
	const erklaerung: Record<AfaMethode, string> = {
		sofort: 'Wie eine normale Ausgabe – eigentlich reicht es, sie unter Ausgaben zu erfassen.',
		gwg: 'Voller Abzug im Jahr der Anschaffung. Prüfgröße ist der Nettobetrag (ohne USt), abgezogen wird bei dir der Bruttobetrag.',
		sammelposten:
			'Pauschal 20 % pro Jahr über 5 Jahre, egal in welchem Monat gekauft. Gilt dann für alle Güter über 250 € bis 1.000 € netto dieses Jahres.',
		digital:
			'Nur für Computer, Notebooks, Tablets, Peripherie und Software. Voller Abzug im Anschaffungsjahr, egal wie teuer.',
		linear:
			'Gleichmäßig über die Nutzungsdauer laut amtlicher AfA-Tabelle, im ersten Jahr nur ab dem Kaufmonat.'
	};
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
		<h2 class="ueberschrift-abschnitt">Anschaffung</h2>
		<div class="space-y-4">
			<label class="block text-sm font-medium text-stone-700"
				>Bezeichnung<input
					name="bezeichnung"
					value={v('bezeichnung')}
					class={feld}
					placeholder="z. B. Notebook Lenovo T14"
					aria-invalid={fehler.bezeichnung ? 'true' : undefined}
				/>{@render fehlertext('bezeichnung')}</label
			>
			<div class="grid grid-cols-2 gap-3">
				<label class="block text-sm font-medium text-stone-700"
					>Anschaffungsdatum<input
						type="date"
						name="anschaffungsdatum"
						bind:value={datum}
						class={feld}
						aria-invalid={fehler.anschaffungsdatum ? 'true' : undefined}
					/>{@render fehlertext('anschaffungsdatum')}<span
						class="mt-1 block text-xs font-normal text-stone-500">Lieferung bzw. Übergabe</span
					></label
				>
				<label class="block text-sm font-medium text-stone-700"
					>Bezahlt am <span class="font-normal text-stone-500">(falls abweichend)</span><input
						type="date"
						name="zahlungsdatum"
						value={v('zahlungsdatum')}
						class={feld}
					/>{@render fehlertext('zahlungsdatum')}</label
				>
			</div>
			<div class="grid grid-cols-2 gap-3">
				<label class="block text-sm font-medium text-stone-700"
					>Kaufpreis brutto (€)<input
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
						inputmode="decimal"
						list="steuersaetze"
						class={feld}
					/>{@render fehlertext('steuersatz')}</label
				>
				<datalist id="steuersaetze"
					><option value="19"></option><option value="7"></option><option value="0"
					></option></datalist
				>
			</div>
			{#if betraege}
				<p class="text-sm text-stone-600">
					Netto {formatEuro(betraege.netto)} (Prüfgröße für die Grenzen) · Anschaffungskosten
					<b>{formatEuro(betraege.ak)}</b>
					{kleinunternehmer ? '(brutto – als Kleinunternehmer ohne Vorsteuerabzug)' : '(netto)'}
				</p>
			{/if}
		</div>
	</section>

	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">
			Abschreibung <InfoTipp
				text="Nutzungsdauer: Richtwerte aus der amtlichen AfA-Tabelle des BMF (z. B. Büromöbel 13 Jahre, Pkw 6 Jahre, Smartphone/Kamera je nach Gerät) – bitte für dein Gut nachschlagen."
			/>
		</h2>
		<div class="space-y-3">
			{#each Object.keys(METHODEN) as m (m)}
				{@const key = m as AfaMethode}
				{@const ok = erlaubt.includes(key)}
				<label
					class="flex gap-3 rounded-md border p-3 text-sm {methode === key
						? 'border-teal-600 bg-teal-50'
						: 'border-stone-200'} {ok ? '' : 'opacity-40'}"
				>
					<input
						type="radio"
						name="methode"
						value={key}
						bind:group={methode}
						disabled={!ok}
						class="mt-0.5"
					/>
					<span>
						<span class="font-medium">{METHODEN[key].titel}</span>
						{#if empfohlen === key}<span
								class="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs text-teal-800"
								>Vorschlag</span
							>{/if}
						<span class="mt-0.5 block text-xs text-stone-500">{erklaerung[key]}</span>
					</span>
				</label>
			{/each}
			{@render fehlertext('methode')}
			{#if methode === 'linear'}
				<label class="block w-48 text-sm font-medium text-stone-700"
					>Nutzungsdauer (Jahre)<input
						type="number"
						min="1"
						max="50"
						name="nutzungsdauer"
						bind:value={nd}
						class={feld}
					/></label
				>
			{:else}
				<input type="hidden" name="nutzungsdauer" value="1" />
			{/if}
			{#if plan.length}
				<table class="mt-2 w-full max-w-md text-sm">
					<thead class="text-left text-stone-500"
						><tr
							><th class="py-1 font-medium">Jahr</th><th class="py-1 text-right font-medium">AfA</th
							><th class="py-1 text-right font-medium">Restwert</th></tr
						></thead
					>
					<tbody>
						{#each plan as p (p.jahr)}
							<tr class="border-t border-stone-100"
								><td class="py-1">{p.jahr}</td><td class="py-1 text-right tabular-nums"
									>{formatEuro(p.afaCent)}</td
								><td class="py-1 text-right tabular-nums">{formatEuro(p.restwertCent)}</td></tr
							>
						{/each}
					</tbody>
				</table>
			{/if}
		</div>
	</section>

	<section class="grid gap-4 border-t border-stone-200 pt-6 md:grid-cols-[10rem_1fr]">
		<h2 class="ueberschrift-abschnitt">Belege</h2>
		<div class="space-y-3">
			<BelegAuswahl bind:this={belegAuswahl} />
			{@render fehlertext('belege')}
			<label class="block text-sm font-medium text-stone-700"
				>Bemerkung<input name="bemerkung" value={v('bemerkung')} class={feld} /></label
			>
		</div>
	</section>

	<div class="flex justify-end border-t border-stone-200 pt-6">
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
