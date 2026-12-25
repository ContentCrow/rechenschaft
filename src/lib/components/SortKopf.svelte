<script lang="ts">
	import { setzeQuery } from '#lib/navigation.js';
	import { page } from '$app/state';
	import { sortierungAus } from '#lib/domain/listen.js';
	import Icon from '#lib/components/Icon.svelte';

	/** Spaltenkopf zum Sortieren: 1. Klick aufsteigend, 2. absteigend, 3. ohne Sortierung. */
	let {
		spalte,
		label,
		rechts = false,
		klasse = '',
		zusatz = ''
	}: {
		spalte: string;
		label: string;
		rechts?: boolean;
		klasse?: string;
		zusatz?: string;
	} = $props();
	const aktuell = $derived(sortierungAus(page.url.searchParams));
	const aktiv = $derived(aktuell.sort === spalte);

	function klick() {
		if (!aktiv) setzeQuery({ sort: spalte, richtung: 'auf' });
		else if (aktuell.richtung === 'auf') setzeQuery({ richtung: 'ab' });
		else setzeQuery({ sort: null, richtung: null });
	}
</script>

<th
	class="{klasse} whitespace-nowrap {rechts ? 'text-right' : ''}"
	aria-sort={aktiv ? (aktuell.richtung === 'auf' ? 'ascending' : 'descending') : 'none'}
>
	<button
		type="button"
		onclick={klick}
		class="inline-flex min-h-8 items-center gap-1 underline-offset-4 hover:text-teal-800 hover:underline {aktiv
			? 'text-teal-800'
			: ''} {rechts ? 'flex-row-reverse' : ''}"
		title="Nach {label} sortieren"
	>
		{label}{#if aktiv}<Icon
				name={aktuell.richtung === 'ab' ? 'ab' : 'auf'}
				klasse="size-3.5 shrink-0"
			/>{/if}
	</button>
	{#if zusatz}<span class="block text-klein font-normal tabular-nums">{zusatz}</span>{/if}
</th>
