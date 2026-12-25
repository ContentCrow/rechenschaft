<!-- Eingabefeld mit Vorschlagsliste (Kunde, Artikel). Freitext bleibt möglich. -->
<script lang="ts" generics="T extends { id: number; label: string; zusatz?: string }">
	import { tick } from 'svelte';

	let {
		optionen,
		wert = $bindable(''),
		platzhalter = '',
		klasse = 'feld',
		eingabeName,
		beschriftung,
		beiAuswahl,
		beiEingabe
	}: {
		optionen: T[];
		wert?: string;
		platzhalter?: string;
		klasse?: string;
		eingabeName?: string;
		/** Name des Feldes für Vorleseprogramme, wenn kein <label> es umschließt */
		beschriftung?: string;
		beiAuswahl: (o: T) => void;
		beiEingabe?: (text: string) => void;
	} = $props();

	let offen = $state(false);
	let aktiv = $state(0);
	const uid = $props.id();
	const id = `auswahl-${uid}`;
	const treffer = $derived(
		optionen
			.filter(
				(o) => !wert || `${o.label} ${o.zusatz ?? ''}`.toLowerCase().includes(wert.toLowerCase())
			)
			.slice(0, 8)
	);

	function waehle(o: T) {
		beiAuswahl(o);
		offen = false;
	}
	/** Mit den Pfeiltasten gewählten Treffer in der Liste sichtbar halten */
	async function markiere(i: number) {
		aktiv = Math.max(0, Math.min(i, treffer.length - 1));
		await tick();
		document.getElementById(`${id}-${treffer[aktiv]?.id}`)?.scrollIntoView({ block: 'nearest' });
	}
	function taste(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			offen = true;
			markiere(aktiv + 1);
			e.preventDefault();
		} else if (e.key === 'ArrowUp') {
			markiere(aktiv - 1);
			e.preventDefault();
		} else if (e.key === 'Enter' && offen && treffer[aktiv]) {
			waehle(treffer[aktiv]);
			e.preventDefault();
		} else if (e.key === 'Escape') {
			offen = false;
		}
	}
</script>

<div class="relative">
	<input
		name={eingabeName}
		bind:value={wert}
		placeholder={platzhalter}
		aria-label={beschriftung}
		autocomplete="off"
		role="combobox"
		aria-expanded={offen && treffer.length > 0}
		aria-autocomplete="list"
		aria-controls={offen && treffer.length ? id : undefined}
		aria-activedescendant={offen && treffer[aktiv] ? `${id}-${treffer[aktiv].id}` : undefined}
		class={klasse}
		onfocus={() => {
			offen = true;
			aktiv = 0;
		}}
		onblur={() => setTimeout(() => (offen = false), 150)}
		oninput={() => {
			offen = true;
			aktiv = 0;
			beiEingabe?.(wert);
		}}
		onkeydown={taste}
	/>
	{#if offen && treffer.length}
		<ul
			{id}
			role="listbox"
			class="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-linie-stark bg-flaeche py-1 text-sm shadow-lg"
		>
			{#each treffer as o, i (o.id)}
				<li role="option" id="{id}-{o.id}" aria-selected={i === aktiv}>
					<button
						type="button"
						tabindex="-1"
						class="block w-full px-3 py-2 text-left wrap-anywhere {i === aktiv
							? 'bg-teal-50 text-teal-800'
							: 'hover:bg-flaeche-2'}"
						onmousedown={(e) => {
							e.preventDefault();
							waehle(o);
						}}
					>
						{o.label}{#if o.zusatz}<span class="block text-klein text-leise">{o.zusatz}</span>{/if}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
