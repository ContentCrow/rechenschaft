<script lang="ts">
	import type { SvelteSet } from 'svelte/reactivity';

	let {
		auswahl,
		id,
		name = ''
	}: { auswahl: SvelteSet<number>; id: number; name?: string } = $props();
</script>

<!-- Klick auf die Checkbox soll die Zeile nicht öffnen -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<label class="-m-3 block p-3" onclick={(e) => e.stopPropagation()}>
	<input
		type="checkbox"
		class="rounded border-linie-stark"
		aria-label="{name} auswählen"
		checked={auswahl.has(id)}
		onchange={(e) => (e.currentTarget.checked ? auswahl.add(id) : auswahl.delete(id))}
	/>
</label>
