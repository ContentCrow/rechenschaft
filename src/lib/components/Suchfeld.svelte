<script lang="ts">
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';

	/**
	 * Einheitliches Suchfeld (rechts in der Werkzeugleiste). Sucht per URL-Parameter „q“ und
	 * behält alle übrigen Parameter (Filter, Sortierung) bei.
	 */
	let { platzhalter = 'Suchen', name = 'q' }: { platzhalter?: string; name?: string } = $props();
	const andere = $derived([...page.url.searchParams.entries()].filter(([k]) => k !== name));
</script>

<form
	class="relative ml-auto w-full sm:w-72"
	role="search"
	data-sveltekit-reset="false"
	data-sveltekit-replacestate
>
	{#each andere as [k, v] (k)}<input type="hidden" name={k} value={v} />{/each}
	<label class="block">
		<span class="sr-only">{platzhalter}</span>
		<span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-leise"
			><Icon name="suche" klasse="size-[18px]" /></span
		>
		<input
			type="search"
			{name}
			value={page.url.searchParams.get(name) ?? ''}
			placeholder={platzhalter}
			autocomplete="off"
			class="feld pl-[38px]"
			oninput={(e) => e.currentTarget.form?.requestSubmit()}
		/>
	</label>
</form>
