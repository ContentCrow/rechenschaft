<script lang="ts">
	import { setzeQuery } from '#lib/navigation.js';
	import { page } from '$app/state';

	/** Auswahlliste, die einen URL-Parameter setzt und alle anderen (Suche, Sortierung) behält. */
	let {
		name,
		optionen,
		leer,
		label
	}: { name: string; optionen: (string | number)[]; leer: string; label: string } = $props();
	function wechsel(wert: string) {
		setzeQuery({ [name]: wert || null });
	}
</script>

<select
	aria-label={label}
	class="h-10 rounded-md border-stone-300 text-sm"
	value={page.url.searchParams.get(name) ?? ''}
	onchange={(e) => wechsel(e.currentTarget.value)}
>
	<option value="">{leer}</option>
	{#each optionen as o (o)}<option value={String(o)}>{o}</option>{/each}
</select>
