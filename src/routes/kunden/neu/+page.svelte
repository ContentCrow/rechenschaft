<script lang="ts">
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import KundeFormular from '#lib/components/KundeFormular.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Neuer Kunde · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Neuen Kunden anlegen" zurueck="/kunden" />
<main class="p-3 md:px-6 md:py-4">
	{#key form}
		<KundeFormular
			werte={form?.werte ?? data.werte}
			fehler={form?.fehler}
			zahlungsbedingungen={data.zahlungsbedingungen}
		/>
	{/key}
</main>
