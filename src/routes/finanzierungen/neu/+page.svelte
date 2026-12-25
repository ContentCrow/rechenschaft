<script lang="ts">
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import FinanzierungFormular from '#lib/components/FinanzierungFormular.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Finanzierung erfassen · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Finanzierung erfassen" zurueck="/finanzierungen" />
<main class="p-3 md:px-6 md:py-4">
	{#if data.zuletzt}<div class="mx-auto max-w-3xl"><Hinweis text="Gespeichert." /></div>{/if}
	{#key form}<FinanzierungFormular neu werte={form?.werte ?? {}} fehler={form?.fehler} />{/key}
</main>
