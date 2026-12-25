<script lang="ts">
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import AnlageFormular from '#lib/components/AnlageFormular.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Neue Anlage · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Anlage erfassen" zurueck="/anlagen" />
<main class="p-3 md:px-6 md:py-4">
	{#key form}<AnlageFormular
			werte={form?.werte ?? {}}
			fehler={form?.fehler}
			kleinunternehmer={data.kleinunternehmer}
		/>{/key}
</main>
