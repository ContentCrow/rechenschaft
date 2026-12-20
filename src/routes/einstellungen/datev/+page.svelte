<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { AUSGABEN_KATEGORIEN, KONTEN, type Skr } from '#lib/domain/datev.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let skr = $state<Skr>(untrack(() => data.einstellungen.skr));
	const karte = 'rounded-lg bg-white p-4 shadow-sm md:p-6';
	const eigen = (k: string) => data.einstellungen.konten[k] ?? '';
	const jahr = $derived(data.jahre[0] ?? new Date().getFullYear());
</script>

<svelte:head><title>DATEV · Einstellungen · Rechenschaft</title></svelte:head>

<form
	method="POST"
	action="?/speichern"
	use:enhance={() =>
		async ({ update }) =>
			update({ reset: false })}
	class="mx-auto max-w-3xl space-y-6"
>
	<section class={karte}>
		<h2 class="ueberschrift-abschnitt">DATEV-Export</h2>
		<p class="mt-2 text-sm text-stone-600">
			Für Steuerberatungen, die mit DATEV arbeiten: ein <strong>Buchungsstapel</strong> (DATEV-Format)
			mit allen Zahlungen eines Jahres – Einnahmen, Ausgaben, Anlagen-Anschaffungen, Privateinlagen und
			-entnahmen – zusammen mit allen Belegen als ZIP. Gebucht wird nach dem Zahlungsdatum (EÜR).
		</p>
		<p class="mt-2 text-sm text-stone-600">
			Berater- und Mandantennummer sowie den Kontenrahmen nennt dir deine Kanzlei. Die Kontonummern
			unten sind <strong>Vorschläge</strong> – bitte einmal mit der Kanzlei abstimmen und bei Bedarf anpassen.
			Ein Testimport bei der Kanzlei zeigt, ob alles passt.
		</p>
		<div class="mt-4 grid gap-3 sm:grid-cols-3">
			<label class="feld-label"
				>Beraternummer<input
					name="berater"
					inputmode="numeric"
					value={data.einstellungen.berater}
					class="mt-1 feld"
				/></label
			>
			<label class="feld-label"
				>Mandantennummer<input
					name="mandant"
					inputmode="numeric"
					value={data.einstellungen.mandant}
					class="mt-1 feld"
				/></label
			>
			<label class="feld-label"
				>Kontenrahmen<select name="skr" bind:value={skr} class="mt-1 feld">
					<option value="03">SKR03</option>
					<option value="04">SKR04</option>
				</select></label
			>
		</div>
		{#if form && 'fehler' in form}
			{#each form.fehler as f (f)}<Hinweis art="fehler" text={f} />{/each}
		{:else if form && 'gespeichert' in form}{#key form}<Hinweis />{/key}{/if}
		<div class="mt-4 flex flex-wrap items-center gap-3">
			<button class="knopf-primaer">Speichern</button>
			{#if data.fehlt.length}
				<span class="text-sm text-amber-800">Für den Export fehlt: {data.fehlt.join(', ')}.</span>
			{:else}
				<a href={resolve(`euer/steuerberatung?jahr=${jahr}`)} class="knopf-sekundaer"
					>Übergabe {jahr} vorbereiten</a
				>
				<span class="text-xs text-stone-500"
					>Andere Jahre: auf der EÜR-Seite unter „Exportieren“.</span
				>
			{/if}
		</div>
	</section>

	<section class={karte}>
		<h2 class="ueberschrift-abschnitt">Konten</h2>
		<p class="mt-2 text-sm text-stone-600">
			Leer lassen = Vorschlag für SKR{skr} verwenden. Die Art jeder Ausgabe legst du in der Ausgabe fest
			(„Art der Ausgabe“); ohne Angabe landet sie auf „Sonstige betriebliche Aufwendungen“.
		</p>
		{#snippet zeile(k: string, titel: string, vorschlag: string)}
			<label class="grid grid-cols-[1fr_7rem] items-center gap-3 py-1.5 text-sm text-stone-700">
				<span>{titel}</span>
				<input
					name="konto_{k}"
					inputmode="numeric"
					value={eigen(k)}
					placeholder={vorschlag}
					aria-label="Konto {titel}"
					class="feld text-right tabular-nums"
				/>
			</label>
		{/snippet}
		<h3 class="mt-4 ueberschrift-klein">Allgemein</h3>
		<div class="divide-y divide-stone-100">
			{#each Object.entries(KONTEN) as [k, x] (k)}{@render zeile(k, x.titel, x.konto[skr])}{/each}
		</div>
		<h3 class="mt-4 ueberschrift-klein">Ausgaben</h3>
		<div class="divide-y divide-stone-100">
			{#each Object.entries(AUSGABEN_KATEGORIEN) as [k, x] (k)}{@render zeile(
					k,
					x.titel,
					x.konto[skr]
				)}{/each}
		</div>
		<button class="mt-4 knopf-primaer">Speichern</button>
	</section>
</form>
