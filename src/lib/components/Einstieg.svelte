<script lang="ts">
	import type { Snippet } from 'svelte';
	import Wortmarke from './Wortmarke.svelte';

	/**
	 * Rahmen für die Schritte vor der eigentlichen App (Einrichtung, Wiederherstellung, Willkommen):
	 * links dieselbe dunkle Fläche wie später die Seitenleiste, rechts die eine Aufgabe.
	 */
	let { seite, children }: { seite?: Snippet; children: Snippet } = $props();
</script>

<div
	class="grid w-full max-w-4xl overflow-hidden rounded-xl border border-linie bg-flaeche shadow-lg md:grid-cols-[15rem_minmax(0,1fr)]"
>
	<div class="immer-dunkel bg-leiste p-6 text-sm text-leiste-text md:p-7">
		<Wortmarke klasse="text-xl" />
		{@render seite?.()}
	</div>
	<div class="p-6 sm:p-8">{@render children()}</div>
</div>
