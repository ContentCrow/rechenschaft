<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { layoutKontext } from '#lib/layoutKontext.js';
	import { page } from '$app/state';
	import type { ResolvedPathname } from '$app/types';

	/** `kurz`: optionaler kürzerer Titel für schmale Bildschirme. */
	let {
		titel,
		kurz,
		zurueck,
		zurueckText,
		pfad,
		aktionen
	}: {
		titel: string;
		kurz?: string;
		/** Übergeordnete Seite (ein Brotkrümel, mit `resolve()`); Beschriftung aus dem Ziel abgeleitet. */
		zurueck?: ResolvedPathname;
		zurueckText?: string;
		/** Mehrstufiger Pfad (überschreibt `zurueck`), z. B. Rechnungen › Rechnung 0001. */
		pfad?: { label: string; href: ResolvedPathname }[];
		aktionen?: Snippet;
	} = $props();
	const BEREICHE: Record<string, string> = {
		rechnungen: 'Rechnungen',
		kunden: 'Kunden',
		artikel: 'Artikel',
		ausgaben: 'Ausgaben',
		anlagen: 'Anlagen',
		finanzierungen: 'Finanzierungen',
		todos: 'To-dos',
		notizen: 'Notizen',
		zeiten: 'Zeiten',
		euer: 'EÜR',
		einstellungen: 'Einstellungen'
	};
	const zurueckLabel = $derived.by(() => {
		if (zurueckText) return zurueckText;
		// resolve() liefert bei der Server-Darstellung relative Pfade („../rechnungen/12“)
		const teile = (zurueck ?? '')
			.split(/[?#]/)[0]
			.split('/')
			.filter((t) => t && t !== '.' && t !== '..');
		// /rechnungen/12 → „Rechnung“, /kunden → „Kunden“
		if (teile.length > 1 && teile[0] === 'rechnungen') return 'Rechnung';
		return BEREICHE[teile[0]] ?? 'Zurück';
	});
	/** Symbol des Bereichs links vor dem Pfad (wie im Menü). */
	const SYMBOLE: Record<string, string> = {
		'': 'dashboard',
		rechnungen: 'rechnung',
		angebote: 'rechnung',
		kunden: 'kunden',
		zeiten: 'uhr',
		todos: 'todo',
		notizen: 'sprechblase',
		artikel: 'artikel',
		ausgaben: 'ausgaben',
		finanzierungen: 'finanzierung',
		anlagen: 'anlagen',
		euer: 'euer',
		einstellungen: 'einstellungen',
		admin: 'schild'
	};
	const symbol = $derived(SYMBOLE[page.url.pathname.split('/')[1] ?? ''] ?? null);
	const kruemel = $derived(pfad ?? (zurueck ? [{ label: zurueckLabel, href: zurueck }] : []));
	const layout = layoutKontext();
	const rund = 'shrink-0 rounded-md p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900';
</script>

<!--
	Mobil: eine kompakte Zeile (Menü · Zurück · Titel · Suche); passen die Aktionen nicht daneben,
	rutschen sie in eine eigene, waagrecht scrollbare Zeile. Ab md stehen sie rechts daneben oder, wenn
	der Titel sonst zu wenig Platz hätte, in einer zweiten Zeile.
-->
<header
	class="sticky top-0 z-10 flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-stone-200 bg-white px-2 py-2 md:min-h-16 md:gap-x-4 md:px-6 md:py-3 print:static"
>
	<!-- Detailseiten (mit Zurück) haben meist mehrere Aktionen: Titel mobil immer in voller Breite -->
	<div
		class="flex min-w-0 flex-1 items-center gap-1 md:gap-4 {kruemel.length
			? 'basis-full md:basis-96'
			: 'basis-48 md:basis-64'}"
	>
		{#if layout}
			<button
				type="button"
				class="{rund} md:hidden"
				aria-label="Menü öffnen"
				onclick={layout.menueOeffnen}><Icon name="menue" /></button
			>
		{/if}

		{#if symbol}
			<span
				class="hidden shrink-0 text-stone-500 md:-my-3 md:mr-1 md:flex md:items-center md:self-stretch md:border-r md:border-stone-200 md:pr-5"
				aria-hidden="true"><Icon name={symbol} /></span
			>
		{/if}
		<!-- Brotkrümel: übergeordnete Seiten als Links, aktuelle Seite als Überschrift.
			Mobil nur die direkt übergeordnete Seite. -->
		<nav
			aria-label="Brotkrümelpfad"
			class="flex min-w-0 flex-1 items-baseline gap-1.5 text-base md:gap-2 md:text-xl"
		>
			{#each kruemel as k, i (k.href)}
				<a
					href={k.href}
					class="shrink-0 truncate text-stone-500 hover:text-teal-700 hover:underline max-md:max-w-[8rem] {i <
					kruemel.length - 1
						? 'max-md:hidden'
						: ''}">{k.label}</a
				><span
					class="shrink-0 text-stone-300 {i < kruemel.length - 1 ? 'max-md:hidden' : ''}"
					aria-hidden="true">›</span
				>
			{/each}
			<h1 class="min-w-0 truncate font-semibold" title={titel} aria-current="page">
				{#if kurz}<span class="md:hidden print:hidden">{kurz}</span><span
						class="hidden md:inline print:inline">{titel}</span
					>{:else}{titel}{/if}
			</h1>
		</nav>
		{#if layout}
			<button
				type="button"
				class="{rund} md:hidden"
				aria-label="Suchen"
				onclick={layout.sucheOeffnen}><Icon name="suche" /></button
			>
			<button
				type="button"
				class="{rund} relative md:hidden"
				aria-label="Benachrichtigungen{layout.ungelesen ? ` (${layout.ungelesen} neu)` : ''}"
				onclick={layout.glockeOeffnen}
				><Icon name="glocke" />{#if layout.ungelesen}<span
						class="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-gefahr px-1 text-center text-[10px] leading-4 font-semibold"
						>{layout.ungelesen > 99 ? '99+' : layout.ungelesen}</span
					>{/if}</button
			>
		{/if}
	</div>
	{#if aktionen}
		<div
			class="-mx-2 flex max-w-[calc(100%+1rem)] items-center gap-2 overflow-x-auto px-2 whitespace-nowrap *:shrink-0 md:mx-0 md:ml-auto md:max-w-full md:flex-wrap md:overflow-visible md:px-0"
		>
			{@render aktionen()}
		</div>
	{/if}
</header>
