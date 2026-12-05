<script lang="ts">
	import RechnungsDokument from '#lib/components/RechnungsDokument.svelte';
	import RechnungsUeberlagerung from '#lib/components/RechnungsUeberlagerung.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.dok.dateiname}</title></svelte:head>
{#if data.ueberlagerung}
	<RechnungsUeberlagerung info={data.dok.info} seiten={data.ueberlagerung} />
{:else}
	<RechnungsDokument dok={data.dok} druck />
{/if}
