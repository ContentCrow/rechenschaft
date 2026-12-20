<script lang="ts">
	import Auswahlfeld from '#lib/components/Auswahlfeld.svelte';

	/**
	 * Durchsuchbare Kundenauswahl (Name oder Kunden-Nr. tippen). Mit `name` steht die gewählte
	 * Kunden-ID in einem versteckten Formularfeld; `beiWahl` meldet jede Auswahl (null = keiner).
	 */
	let {
		kunden,
		wert = $bindable(null),
		name,
		leerText = 'Alle Kunden',
		platzhalter = 'Kunde suchen …',
		klasse = 'h-10 w-full rounded-md border-stone-300 pr-8 text-sm',
		beschriftung = 'Kunde',
		beiWahl
	}: {
		kunden: { id: number; name: string; nummer: string }[];
		wert?: number | null;
		name?: string;
		leerText?: string;
		platzhalter?: string;
		klasse?: string;
		/** Name des Feldes für Vorleseprogramme */
		beschriftung?: string;
		beiWahl?: (id: number | null) => void;
	} = $props();

	const optionen = $derived([
		{ id: 0, label: leerText },
		...kunden.map((k) => ({ id: k.id, label: k.name, zusatz: `Nr. ${k.nummer}` }))
	]);
	const labelVon = (id: number | null) => (id ? (kunden.find((k) => k.id === id)?.name ?? '') : '');
	let text = $state(labelVon(wert));
	// Wert von außen geändert (z. B. Formular zurückgesetzt) → Text nachziehen
	let zuletzt = wert;
	$effect.pre(() => {
		if (wert !== zuletzt) {
			zuletzt = wert;
			text = labelVon(wert);
		}
	});

	function setze(id: number | null) {
		wert = id;
		zuletzt = id;
		text = labelVon(id);
		beiWahl?.(id);
	}
</script>

<div
	class="relative min-w-0"
	onfocusin={(e) => {
		if (e.target instanceof HTMLInputElement && e.target.role === 'combobox') e.target.select();
	}}
	onfocusout={(e) => {
		// Beim Verlassen ohne Auswahl den Namen des gewählten Kunden wiederherstellen
		if (!e.currentTarget.contains(e.relatedTarget as Node | null))
			setTimeout(() => (text = labelVon(wert)), 200);
	}}
>
	<Auswahlfeld
		{optionen}
		bind:wert={text}
		platzhalter={wert ? platzhalter : leerText}
		{klasse}
		{beschriftung}
		beiAuswahl={(o) => setze(o.id || null)}
	/>
	{#if name}<input type="hidden" {name} value={wert ?? ''} />{/if}
	{#if wert}
		<button
			type="button"
			class="absolute inset-y-0 right-2 my-auto h-6 rounded px-1 text-stone-400 hover:text-stone-700"
			aria-label="Auswahl aufheben"
			onclick={() => setze(null)}>×</button
		>
	{/if}
</div>
