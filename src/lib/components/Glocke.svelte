<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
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
			class="flex gap-3 px-4 py-3 hover:bg-flaeche-2 {b.gelesenAm ? '' : 'bg-teal-50'}"
			onclick={() => (offen = false)}
		>
			<span
				class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold {b.art.endsWith(
					'ueberfaellig'
				)
					? 'bg-rot-hell text-rot'
					: b.gelesenAm
						? 'bg-stein text-stein-text'
						: 'bg-teal-100 text-teal-800'}"
				aria-hidden="true">{b.art.endsWith('ueberfaellig') ? '!' : 'i'}</span
			>
			<span class="min-w-0 flex-1 text-sm">
				<span class="block {b.gelesenAm ? 'text-stone-700' : 'font-semibold'}">{b.titel}</span>
				{#if b.text}<span class="block text-leise">{b.text}</span>{/if}
				<span class="mt-0.5 block text-klein text-leise">{zeit(b.erstelltAm)}</span>
			</span>
		</a>
	</li>
{/snippet}

{#if offen}
	<button
		type="button"
		class="fixed inset-0 z-40 bg-leiste/50"
		aria-label="Benachrichtigungen schließen"
		onclick={() => (offen = false)}
	></button>
	<aside
		class="fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-flaeche shadow-2xl sm:w-[26rem]"
		aria-label="Benachrichtigungen"
	>
		<header class="flex flex-wrap items-center gap-2 border-b border-linie px-4 py-3">
			<h2 class="flex-1 ueberschrift-abschnitt">Benachrichtigungen</h2>
			<button
				type="button"
				class="order-last knopf-sekundaer whitespace-normal"
				disabled={!neu.length}
				onclick={alleGelesen}>Alle als gelesen markieren</button
			>
			<button
				type="button"
				class="knopf-symbol size-9"
				aria-label="Schließen"
				onclick={() => (offen = false)}><Icon name="schliessen" klasse="size-4" /></button
			>
		</header>
		<div class="min-h-0 flex-1 overflow-y-auto">
			{#if neu.length}
				<h3 class="px-4 pt-3 pb-1 text-klein font-semibold text-leise">Neu</h3>
				<ul class="divide-y divide-linie">
					{#each neu as b (b.id)}{@render eintrag(b)}{/each}
				</ul>
			{/if}
			{#if aelter.length}
				<h3 class="px-4 pt-4 pb-1 text-klein font-semibold text-leise">Älter</h3>
				<ul class="divide-y divide-linie">
					{#each aelter as b (b.id)}{@render eintrag(b)}{/each}
				</ul>
			{/if}
			{#if !liste.length}
				<p class="p-6 text-center text-sm text-leise">Keine Benachrichtigungen.</p>
			{/if}
		</div>
		<footer class="border-t border-linie px-4 py-3 text-right">
			<a
				href={resolve('/einstellungen/benachrichtigungen')}
				class="text-sm text-teal-700 hover:underline"
				onclick={() => (offen = false)}>Benachrichtigungen einstellen</a
			>
		</footer>
	</aside>
{/if}
