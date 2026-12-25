<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { sortiereAblage, ziehtDateien } from '#lib/domain/ablage.js';

	/**
	 * Feld zum Ablegen von Dateien per Drag'n'Drop; Klick (oder Tippen) öffnet die Dateiauswahl.
	 * Zwei Arten:
	 * - Mit `name`: Das echte Datei-Feld wird mit dem Formular gesendet (bind:dateien optional).
	 * - Mit `beiAuswahl`: Die Dateien gehen an den Rückruf, das Feld selbst bleibt leer
	 *   (z. B. BelegAuswahl, die Fotos verkleinert und eine eigene Liste führt).
	 */
	let {
		accept,
		mehrere = false,
		name,
		required = false,
		dateien = $bindable(null),
		beiAuswahl,
		filtern = true,
		text,
		hinweis,
		klasse = '',
		flach = false
	}: {
		accept: string;
		mehrere?: boolean;
		name?: string;
		required?: boolean;
		dateien?: FileList | null;
		beiAuswahl?: (dateien: File[]) => void;
		/** false: Abgelegtes ungeprüft weitergeben (der Rückruf prüft selbst). */
		filtern?: boolean;
		/** Ersetzt „Datei(en) hierher ziehen“. */
		text?: string;
		/** Kleine Zeile darunter, z. B. erlaubte Formate. */
		hinweis?: string;
		klasse?: string;
		/** Eine Zeile hoch, wenn das Ablegen nur nebenbei vorkommt */
		flach?: boolean;
	} = $props();

	let feld: HTMLInputElement | undefined = $state();
	let tiefe = $state(0);
	let meldung = $state('');
	const ueber = $derived(tiefe > 0);
	const zielText = $derived(text ?? (mehrere ? 'Dateien hierher ziehen' : 'Datei hierher ziehen'));

	function setzen(liste: File[]) {
		if (beiAuswahl) {
			beiAuswahl(liste);
			return;
		}
		if (!feld) return;
		const dt = new DataTransfer();
		for (const f of liste) dt.items.add(f);
		feld.files = dt.files;
		dateien = feld.files;
		// wie eine Auswahl im Dialog melden (für Formulare, die auf change hören)
		feld.dispatchEvent(new Event('change', { bubbles: true }));
	}

	function ablegen(e: DragEvent) {
		if (!ziehtDateien(e)) return;
		e.preventDefault();
		tiefe = 0;
		const alle = [...(e.dataTransfer?.files ?? [])];
		if (!filtern) {
			meldung = '';
			if (alle.length) setzen(mehrere ? alle : alle.slice(0, 1));
			return;
		}
		const { passend, abgelehnt, zuViele } = sortiereAblage(alle, accept, mehrere);
		const teile: string[] = [];
		if (abgelehnt.length) teile.push(`Nicht passend: ${abgelehnt.join(', ')}`);
		if (zuViele) teile.push('Hier ist nur eine Datei möglich – die erste wurde übernommen.');
		if (passend.length) setzen(passend);
		meldung = teile.join(' '); // nach setzen: dessen change-Ereignis leert die Meldung
	}

	function gewaehlt() {
		meldung = '';
		if (beiAuswahl) {
			beiAuswahl([...(feld?.files ?? [])]);
			if (feld) feld.value = '';
		} else dateien = feld?.files ?? null;
	}

	// Formular zurückgesetzt (z. B. nach dem Speichern): Anzeige mitleeren
	$effect(() => {
		const form = feld?.form;
		if (!form) return;
		const leeren = () => (dateien = null);
		form.addEventListener('reset', leeren);
		return () => form.removeEventListener('reset', leeren);
	});

	const kb = (b: number) =>
		b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;
	const gewaehlte = $derived(beiAuswahl ? [] : [...(dateien ?? [])]);
</script>

<div class={klasse}>
	<label
		class="flex cursor-pointer items-center justify-center rounded-lg border border-dashed text-sm transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal-600 {flach
			? 'flex-wrap gap-x-3 px-4 py-2.5'
			: 'flex-col gap-1 px-4 py-5 text-center'} {ueber
			? 'border-teal-600 bg-teal-50 text-teal-900'
			: 'border-linie-stark bg-flaeche-2 text-stone-800 hover:border-teal-700 hover:bg-teal-50'}"
		ondragenter={(e) => {
			if (!ziehtDateien(e)) return;
			e.preventDefault();
			tiefe++;
		}}
		ondragover={(e) => {
			if (!ziehtDateien(e)) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
		}}
		ondragleave={(e) => {
			if (ziehtDateien(e)) tiefe = Math.max(0, tiefe - 1);
		}}
		ondrop={ablegen}
	>
		<input
			bind:this={feld}
			type="file"
			class="sr-only"
			{name}
			{accept}
			multiple={mehrere}
			required={required && !beiAuswahl}
			onchange={gewaehlt}
		/>
		<Icon
			name="hochladen"
			klasse="{flach ? 'size-5' : 'size-6'} {ueber ? 'text-teal-700' : 'text-leise'}"
		/>
		<span class="font-medium">
			{#if ueber}Loslassen zum Hinzufügen{:else}
				<span class="pointer-coarse:hidden">{zielText} oder <u>auswählen</u></span>
				<span class="hidden pointer-coarse:inline"
					><u>{mehrere ? 'Dateien' : 'Datei'} auswählen</u></span
				>
			{/if}
		</span>
		{#if hinweis}<span class="text-klein text-leise">{hinweis}</span>{/if}
	</label>
	{#if gewaehlte.length}
		<p class="mt-2 text-sm text-stone-700">
			✓ {#if gewaehlte.length === 1}{gewaehlte[0].name}
				<span class="text-stone-500">({kb(gewaehlte[0].size)})</span>
			{:else}{gewaehlte.length} Dateien:
				<span class="text-stone-500">{gewaehlte.map((f) => f.name).join(', ')}</span>{/if}
		</p>
	{/if}
	{#if meldung}<p class="mt-2 text-sm text-rot" role="alert">{meldung}</p>{/if}
</div>
