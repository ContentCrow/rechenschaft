<script lang="ts">
	import { goto } from '$app/navigation';
	import type { Nachbarn } from '#lib/server/blaettern.js';

	/** Vorher/Weiter-Knöpfe für Einzelansichten; Tastatur: Alt + ← / →. */
	let { n }: { n: Nachbarn } = $props();
	const knopf = 'knopf-symbol size-9';

	function taste(e: KeyboardEvent) {
		if (!e.altKey || e.ctrlKey || e.metaKey) return;
		const ziel = e.target as HTMLElement;
		if (ziel.closest('input, textarea, select, [contenteditable]')) return;
		/* eslint-disable svelte/no-navigation-without-resolve -- fertiger App-Pfad aus
		   nachbarn() (feste Route plus Query der Liste), siehe #lib/server/blaettern.ts */
		if (e.key === 'ArrowLeft' && n.vorher) goto(n.vorher);
		if (e.key === 'ArrowRight' && n.nachher) goto(n.nachher);
		/* eslint-enable svelte/no-navigation-without-resolve */
	}
</script>

<svelte:window onkeydown={taste} />

{#if n.gesamt > 1 && n.position}
	<nav class="flex items-center gap-1" aria-label="Blättern">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus nachbarn(), siehe oben -->
		{#if n.vorher}
			<a href={n.vorher} class={knopf} title="Vorheriger Eintrag (Alt + ←)" aria-label="Vorheriger"
				>‹</a
			>
		{:else}<span class="{knopf} opacity-30" aria-hidden="true">‹</span>{/if}
		<span class="w-16 text-center text-xs text-stone-500 tabular-nums"
			>{n.position} / {n.gesamt}</span
		>
		{#if n.nachher}
			<a href={n.nachher} class={knopf} title="Nächster Eintrag (Alt + →)" aria-label="Nächster"
				>›</a
			>
		{:else}<span class="{knopf} opacity-30" aria-hidden="true">›</span>{/if}
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</nav>
{/if}
