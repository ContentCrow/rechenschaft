<script lang="ts">
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import AnlageFormular from '#lib/components/AnlageFormular.svelte';
	import BelegListe from '#lib/components/BelegListe.svelte';
	import Blaettern from '#lib/components/Blaettern.svelte';
	import Aktivitaeten from '#lib/components/Aktivitaeten.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const fw = $derived(form && 'werte' in form ? form : null);
	const a = $derived(data.anlage);
</script>

<svelte:head><title>{a.bezeichnung} · Rechenschaft</title></svelte:head>
<Kopfzeile titel={a.bezeichnung} zurueck="/anlagen">
	{#snippet aktionen()}
		<Blaettern n={data.blaettern} />
		<form
			method="POST"
			action={aktion('loeschen')}
			use:enhance={mitBestaetigung(`„${a.bezeichnung}“ samt Belegen löschen?`)}
		>
			<button class="knopf-gefahr">Löschen</button>
		</form>
	{/snippet}
</Kopfzeile>
<main class="space-y-6 p-3 md:px-6 md:py-4">
	{#key [form, a.id]}
		<AnlageFormular
			gespeichert={Boolean(form && 'gespeichert' in form)}
			werte={fw?.werte ?? a}
			fehler={fw?.fehler}
			kleinunternehmer={data.kleinunternehmer}
		/>
	{/key}
	<div class="mx-auto max-w-3xl space-y-6">
		{#if form && 'belegFehler' in form}<p class="rounded bg-rot-hell p-3 text-sm text-rot">
				{form.belegFehler}
			</p>{/if}
		{#if form && 'doppelteBelege' in form && form.doppelteBelege?.length}
			<p class="rounded bg-klaeren-hell p-3 text-sm text-klaeren">
				Nicht erneut gespeichert, weil inhaltsgleich schon vorhanden: {form.doppelteBelege.join(
					', '
				)}
			</p>
		{/if}
		<BelegListe belege={data.belege} erechnungen={data.erechnungen} />
		<Aktivitaeten liste={data.aktivitaeten} />
	</div>
</main>
