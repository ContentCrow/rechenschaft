<script lang="ts">
	import { setzeQuery } from '#lib/navigation.js';
	import { page } from '$app/state';
	import type { SvelteSet } from 'svelte/reactivity';
	import { sortierungAus } from '#lib/domain/listen.js';
	import AuswahlAlle from '#lib/components/AuswahlAlle.svelte';

	/**
	 * Werkzeugzeile über der Kachelansicht (nur mobil): „Alle auswählen“ und Sortierung als
	 * Auswahlliste – entspricht den Spaltenköpfen der Tabelle (gleiche URL-Parameter).
	 */
	let {
		auswahl,
		ids,
		spalten,
		zusatz = ''
	}: {
		auswahl?: SvelteSet<number>;
		ids?: number[];
		spalten: [string, string][];
		zusatz?: string;
	} = $props();
	const aktuell = $derived(sortierungAus(page.url.searchParams));
	const wert = $derived(aktuell.sort ? `${aktuell.sort}:${aktuell.richtung}` : '');

	function waehle(v: string) {
		const [sort, richtung] = v ? v.split(':') : [null, null];
		setzeQuery({ sort, richtung });
	}
</script>

<div class="flex flex-wrap items-center gap-3 md:hidden">
	{#if auswahl && ids}
		<label class="flex items-center gap-2 py-1 text-sm text-leise">
			<AuswahlAlle {auswahl} {ids} /> Alle
		</label>
	{/if}
	{#if zusatz}<span class="text-sm text-leise tabular-nums">{zusatz}</span>{/if}
	<label class="ml-auto flex min-w-0 items-center gap-2 text-sm text-leise">
		<span class="sr-only">Sortierung</span>
		<select
			class="feld w-auto max-w-full pr-9"
			value={wert}
			onchange={(e) => waehle(e.currentTarget.value)}
		>
			<option value="">Standard-Reihenfolge</option>
			{#each spalten as [s, label] (s)}
				<option value="{s}:auf">{label} ↑</option>
				<option value="{s}:ab">{label} ↓</option>
			{/each}
		</select>
	</label>
</div>
