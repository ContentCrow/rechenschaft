<script lang="ts">
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Aenderungen from '#lib/components/Aenderungen.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Neuerungen · Rechenschaft</title></svelte:head>

<Kopfzeile titel="Neuerungen" />
<main class="p-3 md:p-6 xl:pt-5">
	<Aenderungen versionen={data.versionen} installiert={data.installiert} />
</main>
