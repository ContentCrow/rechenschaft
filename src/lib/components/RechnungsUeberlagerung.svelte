<!--
  Zweite Druckebene bei mehrseitigen Rechnungen: wird nach dem eigentlichen Druck über das PDF gelegt.
  Seite 1: nur die Zeile „Seite 1 / N“ unter dem Infoblock. Folgeseiten: kompletter Infoblock oben rechts + Seite.
  Grund: Chromium kann Seitenzahlen nicht in den normalen Seiteninhalt drucken.
-->
<script lang="ts">
	import '@fontsource/open-sans/latin-400.css';
	import '@fontsource/open-sans/latin-600.css';
	import '@fontsource/open-sans/latin-ext-400.css';
	import '@fontsource/open-sans/latin-ext-600.css';
	let { info, seiten }: { info: [string, string][]; seiten: number } = $props();
</script>

{#each Array.from({ length: seiten }, (_, i) => i + 1) as seite (seite)}
	<section class="seite">
		<dl class="infoblock" class:erste={seite === 1}>
			{#each info as [label, wert] (label)}<dt class:verdeckt={seite === 1}>{label}</dt>
				<dd class:verdeckt={seite === 1}>{wert}</dd>{/each}
			<dt>Seite</dt>
			<dd>{seite} / {seiten}</dd>
		</dl>
	</section>
{/each}

<style>
	@page {
		size: A4;
		margin: 0;
	}
	:global(html),
	:global(body) {
		margin: 0;
		background: transparent;
	}
	.seite {
		position: relative;
		width: 210mm;
		height: 297mm;
		break-after: page;
		color: #272d30;
		font-family: 'Open Sans', 'Segoe UI', sans-serif;
		font-size: 10.5pt;
		line-height: 1.28;
	}
	.seite:last-child {
		break-after: auto;
	}
	/* identisch mit .infoblock in RechnungsDokument.svelte */
	.infoblock {
		position: absolute;
		top: 20mm;
		left: 118mm;
		width: 72mm;
		margin: 0;
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: 4mm;
	}
	.infoblock.erste {
		top: 57.4mm;
	}
	dt {
		font-weight: 600;
	}
	dd {
		margin: 0;
		text-align: right;
	}
	.verdeckt {
		visibility: hidden;
	}
</style>
