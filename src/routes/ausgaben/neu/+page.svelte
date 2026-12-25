<script lang="ts">
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import AusgabeFormular from '#lib/components/AusgabeFormular.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Neue Ausgabe · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Ausgabe erfassen" zurueck="/ausgaben" />
<main class="p-3 md:px-6 md:py-4">
	{#if data.zuletzt}<div class="mx-auto max-w-3xl">
			<Hinweis text="Ausgabe {data.zuletzt} gespeichert." />
		</div>{/if}
	{#key [form, data.werte.nummer]}
		<AusgabeFormular
			neu
			werte={form?.werte ?? data.werte}
			fehler={form?.fehler}
			kleinunternehmer={data.kleinunternehmer}
		/>
	{/key}
</main>
