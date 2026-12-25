<script lang="ts">
	import type { SvelteSet } from 'svelte/reactivity';

	/** Kopf-Checkbox: wählt alle sichtbaren Zeilen; nicht mehr sichtbare werden abgewählt. */
	let { auswahl, ids }: { auswahl: SvelteSet<number>; ids: number[] } = $props();
	const alle = $derived(ids.length > 0 && ids.every((id) => auswahl.has(id)));
	const teil = $derived(!alle && ids.some((id) => auswahl.has(id)));
	$effect(() => {
		const sichtbar = new Set(ids);
		for (const id of auswahl) if (!sichtbar.has(id)) auswahl.delete(id);
	});
</script>

<input
	type="checkbox"
	class="rounded border-linie-stark"
	aria-label="Alle auswählen"
	checked={alle}
	indeterminate={teil}
	onchange={() => {
		if (alle) auswahl.clear();
		else for (const id of ids) auswahl.add(id);
	}}
/>
