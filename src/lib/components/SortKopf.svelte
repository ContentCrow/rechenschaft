<script lang="ts">
	import { setzeQuery } from '#lib/navigation.js';
	import { page } from '$app/state';
	import { sortierungAus } from '#lib/domain/listen.js';

	/** Spaltenkopf zum Sortieren: 1. Klick aufsteigend, 2. absteigend, 3. ohne Sortierung. */
	let {
		spalte,
		label,
		rechts = false,
		klasse = 'px-4 py-3',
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
	class="{klasse} font-medium whitespace-nowrap {rechts ? 'text-right' : ''}"
	aria-sort={aktiv ? (aktuell.richtung === 'auf' ? 'ascending' : 'descending') : 'none'}
>
	<button
		type="button"
		onclick={klick}
		class="inline-flex items-center gap-1 hover:text-stone-900 {aktiv
			? 'text-teal-800'
			: ''} {rechts ? 'flex-row-reverse' : ''}"
		title="Nach {label} sortieren"
	>
		{label}<span class="text-xs {aktiv ? '' : 'opacity-30'}" aria-hidden="true"
			>{aktiv && aktuell.richtung === 'ab' ? '▼' : '▲'}</span
		>
	</button>
	{#if zusatz}<span class="block text-xs font-normal">{zusatz}</span>{/if}
</th>
