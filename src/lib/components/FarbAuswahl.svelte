<script lang="ts">
	import { TODO_FARBEN } from '#lib/domain/todoFarben.js';

	/** Kompakte, optionale Farbauswahl für To-dos (Wert im versteckten Feld `name`). */
	let { name = 'farbe', wert = $bindable(null) }: { name?: string; wert?: string | null } =
		$props();
	const farben = Object.entries(TODO_FARBEN);
</script>

<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Farbe">
	<input type="hidden" {name} value={wert ?? ''} />
	<button
		type="button"
		class="flex size-6 items-center justify-center rounded-full border border-linie-stark text-klein text-leise {wert
			? ''
			: 'ring-2 ring-teal-700 ring-offset-2 ring-offset-flaeche'}"
		aria-pressed={!wert}
		title="Keine Farbe"
		aria-label="Keine Farbe"
		onclick={() => (wert = null)}>∅</button
	>
	{#each farben as [schluessel, f] (schluessel)}
		<button
			type="button"
			class="size-6 rounded-full {f.punkt} {wert === schluessel
				? 'ring-2 ring-teal-700 ring-offset-2 ring-offset-flaeche'
				: 'ring-1 ring-linie-stark hover:ring-teal-700'}"
			aria-pressed={wert === schluessel}
			title={f.titel}
			aria-label={f.titel}
			onclick={() => (wert = schluessel)}
		></button>
	{/each}
</div>
