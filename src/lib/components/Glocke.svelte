<script lang="ts">
	import { resolve } from '$app/paths';
	import { invalidate } from '$app/navigation';

	type B = {
		id: number;
		art: string;
		titel: string;
		text: string;
		gelesenAm: Date | null;
		erstelltAm: Date;
	};
	/** Verlauf der letzten Benachrichtigungen als Seitenleiste von rechts. */
	let { liste, offen = $bindable(false) }: { liste: B[]; offen?: boolean } = $props();
	const neu = $derived(liste.filter((b) => !b.gelesenAm));
	const aelter = $derived(liste.filter((b) => b.gelesenAm));
	const zeit = (d: Date) =>
		d.toLocaleString('de-DE', {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	async function alleGelesen() {
		await fetch('/benachrichtigungen', { method: 'POST' });
		await invalidate('app:benachrichtigungen');
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && offen && (offen = false)} />

{#snippet eintrag(b: B)}
	<li>
		<a
			href={resolve(`benachrichtigungen/${b.id}`)}
			data-sveltekit-reload
			class="flex gap-3 px-4 py-3 hover:bg-stone-50 {b.gelesenAm ? '' : 'bg-teal-50/60'}"
			onclick={() => (offen = false)}
		>
			<span
				class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold shadow-sm {b.art.endsWith(
					'ueberfaellig'
				)
					? 'text-red-600'
					: 'text-teal-700'}"
				aria-hidden="true">{b.art.endsWith('ueberfaellig') ? '!' : 'i'}</span
			>
			<span class="min-w-0 flex-1 text-sm">
				<span class="block {b.gelesenAm ? 'text-stone-700' : 'font-medium'}">{b.titel}</span>
				{#if b.text}<span class="block text-stone-600">{b.text}</span>{/if}
				<span class="mt-0.5 block text-xs text-stone-400">{zeit(b.erstelltAm)}</span>
			</span>
		</a>
	</li>
{/snippet}

{#if offen}
	<button
		type="button"
		class="fixed inset-0 z-40 bg-black/30"
		aria-label="Benachrichtigungen schließen"
		onclick={() => (offen = false)}
	></button>
	<aside
		class="fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-white shadow-2xl sm:w-[26rem]"
		aria-label="Benachrichtigungen"
	>
		<header class="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
			<h2 class="flex-1 text-lg font-semibold">Benachrichtigungen</h2>
			<button
				type="button"
				class="rounded-full px-3 py-1.5 text-sm text-teal-700 hover:bg-teal-50 disabled:text-stone-400 disabled:hover:bg-transparent"
				disabled={!neu.length}
				onclick={alleGelesen}>Alle als gelesen markieren</button
			>
			<button
				type="button"
				class="rounded-md px-2 text-2xl leading-none text-stone-400 hover:text-stone-700"
				aria-label="Schließen"
				onclick={() => (offen = false)}>×</button
			>
		</header>
		<div class="min-h-0 flex-1 overflow-y-auto">
			{#if neu.length}
				<h3 class="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-stone-500 uppercase">
					Neu
				</h3>
				<ul class="divide-y divide-stone-100">
					{#each neu as b (b.id)}{@render eintrag(b)}{/each}
				</ul>
			{/if}
			{#if aelter.length}
				<h3 class="px-4 pt-4 pb-1 text-xs font-semibold tracking-wide text-stone-500 uppercase">
					Älter
				</h3>
				<ul class="divide-y divide-stone-100">
					{#each aelter as b (b.id)}{@render eintrag(b)}{/each}
				</ul>
			{/if}
			{#if !liste.length}
				<p class="p-6 text-center text-sm text-stone-500">Keine Benachrichtigungen.</p>
			{/if}
		</div>
		<footer class="border-t border-stone-200 px-4 py-3 text-right">
			<a
				href={resolve('/einstellungen/benachrichtigungen')}
				class="text-sm text-teal-700 hover:underline"
				onclick={() => (offen = false)}>Einstellungen</a
			>
		</footer>
	</aside>
{/if}
