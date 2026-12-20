<!-- Eingabefeld mit Vorschlagsliste (Kunde, Artikel). Freitext bleibt möglich. -->
<script lang="ts" generics="T extends { id: number; label: string; zusatz?: string }">
	let {
		optionen,
		wert = $bindable(''),
		platzhalter = '',
		klasse = '',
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
	function taste(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			offen = true;
			aktiv = Math.min(aktiv + 1, treffer.length - 1);
			e.preventDefault();
		} else if (e.key === 'ArrowUp') {
			aktiv = Math.max(aktiv - 1, 0);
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
			class="absolute z-20 mt-1 max-h-72 w-full min-w-72 overflow-auto rounded-md border border-stone-200 bg-white py-1 text-sm shadow-lg"
		>
			{#each treffer as o, i (o.id)}
				<li role="option" id="{id}-{o.id}" aria-selected={i === aktiv}>
					<button
						type="button"
						tabindex="-1"
						class="block w-full px-3 py-1.5 text-left {i === aktiv
							? 'bg-teal-50'
							: 'hover:bg-stone-50'}"
						onmousedown={(e) => {
							e.preventDefault();
							waehle(o);
						}}
					>
						{o.label}{#if o.zusatz}<span class="block text-xs text-stone-500">{o.zusatz}</span>{/if}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
