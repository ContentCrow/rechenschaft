<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Aufklappmenü für Aktionen. Schließt sich mit Escape (Fokus zurück auf den Knopf), bei Klick daneben,
	 * beim Verlassen mit der Tabulatortaste und nach der Auswahl eines Eintrags.
	 * Einträge bekommen die Klasse `menue-eintrag` (theme.css).
	 */
	let {
		beschriftung,
		knopf,
		klasse = 'knopf-sekundaer',
		children
	}: {
		/** Name für Vorlesegeräte, wenn der Knopf nur ein Symbol zeigt */
		beschriftung?: string;
		knopf: Snippet;
		klasse?: string;
		children: Snippet;
	} = $props();

	let menue: HTMLDetailsElement | undefined = $state();
	let offen = $state(false);

	function zu(fokus = false) {
		offen = false;
		if (fokus) menue?.querySelector('summary')?.focus();
	}
</script>

<svelte:window
	onclick={(e) => {
		if (offen && !menue?.contains(e.target as Node)) zu();
	}}
/>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<details
	bind:this={menue}
	bind:open={offen}
	class="relative"
	onkeydown={(e) => {
		if (e.key !== 'Escape' || !offen) return;
		e.stopPropagation();
		zu(true);
	}}
	onfocusout={(e) => {
		if (e.relatedTarget && !menue?.contains(e.relatedTarget as Node)) zu();
	}}
>
	<summary class="{klasse} cursor-pointer list-none" aria-label={beschriftung}
		>{@render knopf()}</summary
	>
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div
		onclick={(e) => {
			if ((e.target as HTMLElement).closest('a, button')) zu();
		}}
		class="absolute right-0 z-20 mt-2 w-72 rounded-md border border-stone-200 bg-white py-1 whitespace-normal shadow-lg max-md:fixed max-md:inset-x-2 max-md:w-auto"
	>
		{@render children()}
	</div>
</details>
