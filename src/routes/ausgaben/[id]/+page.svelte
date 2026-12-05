<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import AusgabeFormular from '#lib/components/AusgabeFormular.svelte';
	import BelegListe from '#lib/components/BelegListe.svelte';
	import Blaettern from '#lib/components/Blaettern.svelte';
	import Aktivitaeten from '#lib/components/Aktivitaeten.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const fw = $derived(form && 'werte' in form ? form : null);
	const a = $derived(data.ausgabe);
</script>

<svelte:head><title>Ausgabe {a.nummer} · Rechenschaft</title></svelte:head>
<Kopfzeile
	titel="Ausgabe {a.nummer} · {a.empfaenger || a.beschreibung}"
	zurueck={resolve(`ausgaben${data.blaettern.query}`)}
>
	{#snippet aktionen()}
		<Blaettern n={data.blaettern} />
		<form
			method="POST"
			action={aktion('loeschen')}
			use:enhance={mitBestaetigung(
				`Ausgabe ${a.nummer} samt Belegen endgültig löschen? Belege unterliegen der Aufbewahrungspflicht.`
			)}
		>
			<button
				class="rounded-full border border-red-300 px-4 py-2 text-sm text-red-700 hover:bg-red-50"
				>Löschen</button
			>
		</form>
	{/snippet}
</Kopfzeile>
<main class="space-y-6 p-3 md:p-6">
	{#if data.hinweise.length}
		<div class="mx-auto max-w-3xl space-y-1 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
			{#each data.hinweise as h (h)}<p>{h}</p>{/each}
		</div>
	{/if}
	{#key [form, a.id]}
		<AusgabeFormular
			gespeichert={Boolean(form && 'gespeichert' in form)}
			werte={fw?.werte ?? a}
			fehler={fw?.fehler}
			kleinunternehmer={data.kleinunternehmer}
		/>
	{/key}
	<div class="mx-auto max-w-3xl space-y-6">
		{#if form && 'belegFehler' in form}<p class="rounded bg-red-50 p-3 text-sm text-red-700">
				{form.belegFehler}
			</p>{/if}
		{#if form && 'doppelteBelege' in form && form.doppelteBelege?.length}
			<p class="rounded bg-amber-50 p-3 text-sm text-amber-900">
				Nicht erneut gespeichert, weil inhaltsgleich schon vorhanden: {form.doppelteBelege.join(
					', '
				)}
			</p>
		{/if}
		<BelegListe belege={data.belege} erechnungen={data.erechnungen} />
		<Aktivitaeten liste={data.aktivitaeten} />
	</div>
</main>
