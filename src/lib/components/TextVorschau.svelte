<script lang="ts">
	import { vorschauSegmente } from '#lib/domain/platzhalter.js';
	let { text, werte }: { text: string; werte: Record<string, string | number> } = $props();
	const segmente = $derived(vorschauSegmente(text, werte));
</script>

{#if text.trim() === ''}
	<span class="text-stone-400 italic">– kein Text –</span>
{:else}
	<span class="whitespace-pre-line"
		>{#each segmente as s, i (i)}{#if s.platzhalter}<em
					class="font-semibold {s.bekannt ? '' : 'text-red-700 underline decoration-wavy'}"
					title={s.bekannt
						? 'Platzhalter – hier mit Beispielwert'
						: 'Unbekannter Platzhalter – Tippfehler?'}>{s.text}</em
				>{:else}{s.text}{/if}{/each}</span
	>
{/if}
