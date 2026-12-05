<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Blaettern from '#lib/components/Blaettern.svelte';
	import ArtikelFormular from '#lib/components/ArtikelFormular.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const fw = $derived(form && 'werte' in form ? form : null);
</script>

<svelte:head><title>{data.artikel.bezeichnung} · Rechenschaft</title></svelte:head>
<Kopfzeile
	titel="{data.artikel.nummer} · {data.artikel.bezeichnung}"
	zurueck={resolve(`artikel${data.blaettern.query}`)}
>
	{#snippet aktionen()}
		<Blaettern n={data.blaettern} />
		<form method="POST" action={aktion('archivieren')} use:enhance>
			<button class="knopf-sekundaer"
				>{data.artikel.archiviertAm ? 'Wiederherstellen' : 'Archivieren'}</button
			>
		</form>
		<form
			method="POST"
			action={aktion('loeschen')}
			use:enhance={mitBestaetigung('Artikel endgültig löschen?')}
		>
			<button
				class="rounded-full border border-red-300 px-4 py-2 text-sm text-red-700 hover:bg-red-50"
				>Löschen</button
			>
		</form>
	{/snippet}
</Kopfzeile>
<main class="space-y-4 p-3 md:p-6">
	{#if form && 'loeschFehler' in form}<p
			class="mx-auto max-w-3xl rounded bg-red-50 p-3 text-sm text-red-700"
		>
			{form.loeschFehler}
		</p>{/if}
	{#key form}
		<ArtikelFormular
			gespeichert={Boolean(form && 'gespeichert' in form)}
			werte={fw?.werte ?? data.artikel}
			fehler={fw?.fehler}
			einheiten={data.einheiten}
			kleinunternehmer={data.kleinunternehmer}
		/>
	{/key}
</main>
