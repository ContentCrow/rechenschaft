<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';

	/** Kurzer Statushinweis direkt am auslösenden Knopf; verschwindet nach einigen Sekunden. */
	let {
		text = 'Gespeichert.',
		art = 'erfolg',
		dauerMs = 6000
	}: { text?: string; art?: 'erfolg' | 'fehler'; dauerMs?: number } = $props();
	let sichtbar = $state(true);
	onMount(() => {
		if (art === 'fehler') return;
		const t = setTimeout(() => (sichtbar = false), dauerMs);
		return () => clearTimeout(t);
	});
</script>

{#if sichtbar}
	<p
		role="status"
		aria-live="polite"
		out:fade={{ duration: 300 }}
		class="mt-2 text-right text-sm {art === 'erfolg' ? 'text-teal-800' : 'text-red-700'}"
	>
		{art === 'erfolg' ? '✓ ' : ''}{text}
	</p>
{/if}
