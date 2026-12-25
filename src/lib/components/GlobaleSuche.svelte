<script lang="ts">
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import type { Gruppe, Treffer } from '#lib/server/suche.js';

	/** Globaler Such-Dialog: Lupe im Menü oder Strg/⌘ + K. `schmal`: Menü eingeklappt. */
	let { schmal = false }: { schmal?: boolean } = $props();
	let dialog: HTMLDialogElement | undefined = $state();
	let eingabe: HTMLInputElement | undefined = $state();
	let q = $state('');
	let gruppen = $state<Gruppe[]>([]);
	let gewaehlt = $state(0);
	let laedt = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let abbruch: AbortController | undefined;

	const flach = $derived(gruppen.flatMap((g) => g.treffer));
	const aktiv = $derived<Treffer | undefined>(flach[gewaehlt]);
	const zielText = $derived(gruppen.find((g) => g.typ === aktiv?.typ)?.ziel ?? 'Öffnen');
	const ICON: Record<Treffer['typ'], string> = {
		kunde: 'kunden',
		rechnung: 'rechnung',
		angebot: 'datei',
		artikel: 'artikel',
		ausgabe: 'ausgaben',
		anlage: 'anlagen',
		finanzierung: 'finanzierung',
		notiz: 'notiz',
		todo: 'todo'
	};

	export function oeffnen() {
		dialog?.showModal();
		eingabe?.select();
	}
	function schliessen() {
		dialog?.close();
	}

	function suchen() {
		clearTimeout(timer);
		timer = setTimeout(async () => {
			abbruch?.abort();
			if (q.trim().length < 2) {
				gruppen = [];
				return;
			}
			abbruch = new AbortController();
			laedt = true;
			try {
				const r = await fetch(`/suche?q=${encodeURIComponent(q)}`, { signal: abbruch.signal });
				if (r.ok) {
					gruppen = await r.json();
					gewaehlt = 0;
				}
			} catch {
				/* abgebrochen */
			} finally {
				laedt = false;
			}
		}, 150);
	}

	function oeffneTreffer(t: Treffer | undefined) {
		if (!t) return;
		schliessen();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- fertiger App-Pfad aus #lib/server/suche.ts (feste Routen, teils mit Query und Anker)
		goto(t.href);
	}

	function taste(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			gewaehlt = Math.min(flach.length - 1, gewaehlt + 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			gewaehlt = Math.max(0, gewaehlt - 1);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			oeffneTreffer(aktiv);
		} else if (e.key === 'Escape') {
			// Suchfelder leeren sonst bei Esc nur den Text – der Dialog soll sofort zugehen
			e.preventDefault();
			schliessen();
		}
	}

	function global(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			oeffnen();
		}
	}
	$effect(() => {
		document.querySelector(`[data-treffer="${gewaehlt}"]`)?.scrollIntoView({ block: 'nearest' });
	});
</script>

<svelte:window onkeydown={global} />

<dialog
	bind:this={dialog}
	class="m-auto mt-2 w-[calc(100vw-1rem)] fenster p-0 md:mt-[10vh] {schmal
		? 'md:left-16 md:w-[min(48rem,calc(100vw-8rem))]'
		: 'md:left-56 md:w-[min(48rem,calc(100vw-16rem))]'}"
	aria-label="Suche"
	onclick={(e) => e.target === dialog && schliessen()}
>
	<div class="flex max-h-[80vh] flex-col">
		<div class="flex items-center gap-3 border-b border-linie px-4 py-3 md:px-6 md:py-4">
			<span class="text-leise"><Icon name="suche" klasse="size-6" /></span>
			<input
				bind:this={eingabe}
				bind:value={q}
				oninput={suchen}
				onkeydown={taste}
				type="text"
				role="searchbox"
				placeholder="Rechenschaft durchsuchen …"
				aria-label="Suchbegriff"
				autocomplete="off"
				class="feld min-w-0 flex-1"
			/>
			{#if laedt}<span class="text-klein text-leise">sucht …</span>{/if}
			<button type="button" class="knopf-symbol size-9" aria-label="Schließen" onclick={schliessen}
				><Icon name="schliessen" klasse="size-4" /></button
			>
		</div>

		{#if q.trim().length >= 2 && !laedt && flach.length === 0}
			<p class="px-6 py-10 text-center text-leise">Keine Treffer für „{q}“.</p>
		{:else if flach.length}
			<div class="grid min-h-0 flex-1 wrap-anywhere md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
				<ul
					class="min-h-0 overflow-y-auto border-r border-linie"
					role="listbox"
					aria-label="Treffer"
				>
					{#each gruppen as g (g.typ)}
						<li
							class="flex items-center gap-2 bg-stein px-4 py-1.5 text-klein font-semibold text-leise"
							role="presentation"
						>
							<Icon name={ICON[g.typ]} klasse="size-4" />{g.titel}
							{#if g.weitere}<span class="ml-auto">+{g.weitere} weitere</span>{/if}
						</li>
						{#each g.treffer as t (t.typ + t.id)}
							{@const i = flach.indexOf(t)}
							<li role="option" aria-selected={i === gewaehlt}>
								<button
									type="button"
									data-treffer={i}
									class="block w-full px-6 py-2 text-left text-sm {i === gewaehlt
										? 'bg-teal-50 text-teal-800 shadow-[inset_3px_0_var(--color-teal-700)]'
										: 'hover:bg-flaeche-2'}"
									onmouseenter={() => (gewaehlt = i)}
									onclick={() => oeffneTreffer(t)}
								>
									<span class="block font-semibold">{t.titel}</span>
									<span class="block text-klein text-leise">{t.untertitel}</span>
								</button>
							</li>
						{/each}
					{/each}
				</ul>
				{#if aktiv}
					<div class="hidden min-h-0 overflow-y-auto p-6 md:block">
						<h2 class="ueberschrift-seite">{aktiv.titel}</h2>
						<p class="text-sm text-leise">{aktiv.untertitel}</p>
						<dl class="mt-6 grid gap-x-4 gap-y-3 text-sm lg:grid-cols-[8rem_1fr]">
							{#each aktiv.details as [k, v] (k)}
								<dt class="font-semibold text-stone-700">{k}</dt>
								<dd class="whitespace-pre-line">
									{#if k === 'E-Mail'}<a href="mailto:{v}" class="text-teal-700 hover:underline"
											>{v}</a
										>{:else}{v}{/if}
								</dd>
							{/each}
						</dl>
					</div>
				{/if}
			</div>
		{:else}
			<p class="px-6 py-8 text-sm text-leise">
				Kunden, Rechnungen, Artikel, Ausgaben, Anlagen, Finanzierungen, Notizen und To-dos – nach
				Nummer, Name, Adresse, E-Mail oder Beschreibung.
				<span class="mt-2 block text-leise">↑↓ auswählen · Enter öffnen · Esc schließen</span>
			</p>
		{/if}

		<div class="flex flex-wrap items-center justify-between gap-2 border-t border-linie px-6 py-4">
			<button type="button" class="knopf-sekundaer" onclick={schliessen}>Abbrechen</button>
			<button
				type="button"
				disabled={!aktiv}
				onclick={() => oeffneTreffer(aktiv)}
				class="knopf-primaer whitespace-normal">{aktiv ? zielText : 'Treffer öffnen'}</button
			>
		</div>
	</div>
</dialog>
