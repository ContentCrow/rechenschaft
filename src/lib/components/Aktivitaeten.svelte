<script lang="ts">
	let { liste }: { liste: { id: number; text: string; erstelltAm: Date }[] } = $props();
	const zeit = (d: Date) =>
		new Date(d).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<section class="rounded-lg bg-white p-5 shadow-sm">
	<h2 class="ueberschrift-abschnitt">Verlauf</h2>
	<ol class="mt-3 space-y-3 text-sm">
		{#each liste as a (a.id)}
			<li>
				<p>{a.text}</p>
				<p class="text-xs text-stone-500">{zeit(a.erstelltAm)}</p>
			</li>
		{:else}
			<li class="text-stone-500">Noch keine Einträge.</li>
		{/each}
	</ol>
</section>
