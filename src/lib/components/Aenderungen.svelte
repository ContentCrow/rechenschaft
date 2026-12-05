<script lang="ts">
	/** Änderungsliste je Version; die installierte Version ist markiert. */
	let {
		versionen,
		installiert
	}: { versionen: { version: string; datum: string; punkte: string[] }[]; installiert: string } =
		$props();
</script>

<div class="mx-auto max-w-3xl space-y-4">
	{#each versionen as v (v.version)}
		<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
			<h2 class="flex flex-wrap items-baseline gap-x-3 ueberschrift-abschnitt">
				{v.version}
				{#if v.datum}<span class="text-sm font-normal text-stone-500">{v.datum}</span>{/if}
				{#if v.version === installiert}
					<span class="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800"
						>installiert</span
					>
				{/if}
			</h2>
			<ul class="aenderungen mt-3 list-disc space-y-1.5 pl-5 text-sm text-stone-700">
				<!-- eslint-disable-next-line svelte/no-at-html-tags -- aus eigener CHANGELOG.md, maskiert -->
				{#each v.punkte as p (p)}<li>{@html p}</li>{/each}
			</ul>
		</section>
	{/each}
</div>

<style>
	.aenderungen :global(code) {
		border-radius: 0.25rem;
		background: var(--color-stone-100);
		padding: 0 0.25rem;
		font-size: 0.8em;
	}
	.aenderungen :global(strong) {
		color: var(--color-stone-900);
	}
</style>
