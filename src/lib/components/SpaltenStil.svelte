<script lang="ts">
	import { page } from '$app/state';
	import { spaltenCss, type Tabelle } from '#lib/domain/tabellen.js';

	/** Blendet die in den Einstellungen abgewählten Spalten der Tabelle `data-tabelle` aus. */
	let { tabelle }: { tabelle: Tabelle } = $props();
	const css = $derived(spaltenCss(tabelle, page.data.ausgeblendeteSpalten?.[tabelle] ?? []));
</script>

<svelte:head>
	{#if css}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- nur eigene, feste Selektoren -->
		{@html `<style>${css}</style>`}
	{/if}
</svelte:head>
