<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	/**
	 * Kleines ⓘ neben einer Überschrift; der Erklärtext erscheint beim Darüberfahren bzw. Antippen
	 * (Fokus) als Tooltip – statt als Hinweiszeile unter dem Abschnitt.
	 */
	let { text, rechts = false }: { text: string; rechts?: boolean } = $props();
</script>

<span class="group relative inline-flex align-middle font-normal">
	<button
		type="button"
		class="rounded-full p-0.5 text-stone-400 hover:text-teal-700 focus-visible:text-teal-700"
		aria-label="Info: {text}"><Icon name="info" klasse="size-4" /></button
	>
	<span
		role="tooltip"
		class="pointer-events-none absolute top-full z-30 mt-1 hidden w-max max-w-72 tooltip whitespace-pre-line group-focus-within:block group-hover:block {rechts
			? 'right-0'
			: 'left-0'}">{text}</span
	>
</span>
