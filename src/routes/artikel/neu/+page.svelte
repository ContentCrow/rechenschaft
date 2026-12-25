<script lang="ts">
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import ArtikelFormular from '#lib/components/ArtikelFormular.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Neuer Artikel · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Neuen Artikel anlegen" zurueck="/artikel" />
<main class="p-3 md:px-6 md:py-4">
	{#key form}
		<ArtikelFormular
			werte={form?.werte ?? data.werte}
			fehler={form?.fehler}
			einheiten={data.einheiten}
			kleinunternehmer={data.kleinunternehmer}
		/>
	{/key}
</main>
