<script lang="ts">
	import { bloecke, type Inline } from '#lib/domain/formatierung.js';

	/** Notiztext mit **fett**, *kursiv*, Aufzählungen und klickbaren Links (ohne HTML). */
	let { text, klasse = '' }: { text: string; klasse?: string } = $props();
	const teile = $derived(bloecke(text, true));
</script>

{#snippet zeile(z: Inline[])}{#each z as i, n (n)}{#if i.href}<a
				href={i.href}
				target="_blank"
				rel="external noopener noreferrer"
				class="break-words text-teal-700 underline decoration-teal-300 hover:decoration-teal-700"
				class:font-semibold={i.fett}>{i.text}</a
			>{:else if i.fett}<strong>{i.text}</strong>{:else if i.kursiv}<em>{i.text}</em
			>{:else}{i.text}{/if}{/each}{/snippet}

<div class="space-y-2 break-words {klasse}">
	{#each teile as b, n (n)}
		{#if b.art === 'absatz'}
			<p>
				{#each b.zeilen as z, k (k)}{#if k}<br />{/if}{@render zeile(z)}{/each}
			</p>
		{:else if b.geordnet}
			<ol class="list-decimal pl-5" start={b.start}>
				{#each b.punkte as p, k (k)}<li>{@render zeile(p)}</li>{/each}
			</ol>
		{:else}
			<ul class="list-disc pl-5">
				{#each b.punkte as p, k (k)}<li>{@render zeile(p)}</li>{/each}
			</ul>
		{/if}
	{/each}
</div>
