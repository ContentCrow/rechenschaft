<script lang="ts">
	import { TODO_FARBEN } from '#lib/domain/todoFarben.js';

	/** Kompakte, optionale Farbauswahl für To-dos (Wert im versteckten Feld `name`). */
	let { name = 'farbe', wert = $bindable(null) }: { name?: string; wert?: string | null } =
		$props();
	const farben = Object.entries(TODO_FARBEN);
</script>

<div class="flex items-center gap-1" role="group" aria-label="Farbe">
	<input type="hidden" {name} value={wert ?? ''} />
	<button
		type="button"
		class="flex size-6 items-center justify-center rounded-full border border-stone-300 text-xs text-stone-400 {wert
			? ''
			: 'ring-2 ring-teal-600 ring-offset-1'}"
		aria-pressed={!wert}
		title="Keine Farbe"
		aria-label="Keine Farbe"
		onclick={() => (wert = null)}>∅</button
	>
	{#each farben as [schluessel, f] (schluessel)}
		<button
			type="button"
			class="size-6 rounded-full {f.punkt} {wert === schluessel
				? 'ring-2 ring-teal-600 ring-offset-1'
				: 'opacity-70 hover:opacity-100'}"
			aria-pressed={wert === schluessel}
			title={f.titel}
			aria-label={f.titel}
			onclick={() => (wert = schluessel)}
		></button>
	{/each}
</div>
