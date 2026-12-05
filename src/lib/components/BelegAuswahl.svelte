<script lang="ts">
	import { onDestroy } from 'svelte';
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';

	/**
	 * Belege auswählen, per Drag'n'Drop ablegen oder (nur auf Touch-Geräten) direkt fotografieren.
	 * Fotos werden im Browser auf max. 2400 px verkleinert und als JPEG gespeichert
	 * (lesbar, aber ~0,5 statt 5 MB; HEIC wird dabei umgewandelt). Alle Dateien landen im
	 * versteckten Feld „belege“ und werden mit dem Formular gesendet.
	 */
	const MAX_KANTE = 2400;

	/** Für Rückmeldung außerhalb der Komponente (z. B. großer Foto-Knopf oben im Formular). */
	// Startwerte gehen über bind: an die Elternkomponente – das sieht no-useless-assignment nicht
	let {
		// eslint-disable-next-line no-useless-assignment
		anzahl = $bindable(0),
		// eslint-disable-next-line no-useless-assignment
		beschaeftigt = $bindable(false),
		beiDatei
	}: {
		anzahl?: number;
		beschaeftigt?: boolean;
		/** Wird für jede hinzugefügte PDF- oder XML-Datei aufgerufen (z. B. E-Rechnung prüfen). */
		beiDatei?: (datei: File) => void;
	} = $props();
	const istXml = (f: File) =>
		f.type === 'application/xml' || f.type === 'text/xml' || /\.xml$/i.test(f.name);
	const QUALITAET = 0.85;

	let echt: HTMLInputElement | undefined = $state();
	let kamera: HTMLInputElement | undefined = $state();
	let liste = $state<{ datei: File; vorschau: string | null }[]>([]);
	let arbeitet = $state(false);
	let meldung = $state('');

	export function fotografieren() {
		kamera?.click();
	}

	function uebernehmen() {
		if (!echt) return;
		const dt = new DataTransfer();
		for (const x of liste) dt.items.add(x.datei);
		echt.files = dt.files;
		anzahl = liste.length;
	}

	async function verkleinern(f: File, immer: boolean): Promise<File> {
		if (!f.type.startsWith('image/') || f.type === 'image/svg+xml') return f;
		if (!immer && f.size < 1.5 * 1024 * 1024 && (f.type === 'image/jpeg' || f.type === 'image/png'))
			return f;
		try {
			const bild = await createImageBitmap(f, { imageOrientation: 'from-image' });
			const faktor = Math.min(1, MAX_KANTE / Math.max(bild.width, bild.height));
			const c = document.createElement('canvas');
			c.width = Math.round(bild.width * faktor);
			c.height = Math.round(bild.height * faktor);
			c.getContext('2d')!.drawImage(bild, 0, 0, c.width, c.height);
			bild.close();
			const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', QUALITAET));
			if (!blob) return f;
			// Kamerafotos bekommen einen neutralen Namen; der Server benennt sie nach dem Beleg.
			const name = immer ? `foto-${Date.now()}.jpg` : f.name.replace(/\.[^.]+$/, '') + '.jpg';
			return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
		} catch {
			return f; // Format nicht lesbar – der Server prüft und meldet ggf.
		}
	}

	async function hinzufuegen(dateien: Iterable<File> | null, vonKamera: boolean) {
		const neu = [...(dateien ?? [])];
		if (!neu.length) return;
		arbeitet = true;
		beschaeftigt = true;
		meldung = '';
		for (const f of neu) {
			const d = await verkleinern(f, vonKamera);
			if (!/^(application\/pdf|image\/(jpeg|png))$/.test(d.type) && !istXml(d)) {
				meldung = `${f.name}: nur PDF, JPG, PNG oder E-Rechnung (XML).`;
				continue;
			}
			if (d.type === 'application/pdf' || istXml(d)) beiDatei?.(d);
			liste.push({
				datei: d,
				vorschau: d.type.startsWith('image/') ? URL.createObjectURL(d) : null
			});
		}
		uebernehmen();
		arbeitet = false;
		beschaeftigt = false;
	}

	function entfernen(i: number) {
		const [x] = liste.splice(i, 1);
		if (x.vorschau) URL.revokeObjectURL(x.vorschau);
		uebernehmen();
	}

	onDestroy(() => liste.forEach((x) => x.vorschau && URL.revokeObjectURL(x.vorschau)));
	const kb = (b: number) =>
		b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;
</script>

<input
	bind:this={echt}
	type="file"
	name="belege"
	multiple
	class="sr-only"
	tabindex="-1"
	aria-hidden="true"
/>
<input
	bind:this={kamera}
	type="file"
	accept="image/*"
	capture="environment"
	class="hidden"
	onchange={(e) => {
		hinzufuegen(e.currentTarget.files, true);
		e.currentTarget.value = '';
	}}
/>
<!-- nur auf Touch-Geräten; „hidden“ nicht mit inline-flex kombinieren, sonst immer sichtbar -->
<button
	type="button"
	class="mb-2 hidden items-center gap-2 rounded-full border border-stone-300 px-4 py-2 text-sm hover:border-stone-400 hover:bg-stone-100 pointer-coarse:inline-flex"
	onclick={fotografieren}>📷 Foto aufnehmen</button
>
<Ablagefeld
	accept=".pdf,.jpg,.jpeg,.png,.xml,application/pdf,image/jpeg,image/png,application/xml,text/xml"
	mehrere
	filtern={false}
	text="Belege hierher ziehen"
	hinweis="PDF, JPG, PNG oder E-Rechnung (XRechnung als XML, ZUGFeRD als PDF). Mehrere möglich – bei mehrseitigen Belegen einfach weitere Seiten hinzufügen."
	beiAuswahl={(d) => hinzufuegen(d, false)}
/>
{#if arbeitet}<p class="mt-2 text-sm text-stone-500">Bereite Foto vor …</p>{/if}
{#if meldung}<p class="mt-2 text-sm text-red-700">{meldung}</p>{/if}
{#if liste.length}
	<ul class="mt-3 flex flex-wrap gap-3">
		{#each liste as x, i (x)}
			<li class="relative w-28 rounded border border-stone-200 bg-stone-50 p-1 text-xs">
				{#if x.vorschau}
					<img src={x.vorschau} alt="Beleg {i + 1}" class="h-28 w-full rounded object-cover" />
				{:else}
					<div class="flex h-28 items-center justify-center text-3xl">📄</div>
				{/if}
				<p class="mt-1 truncate" title={x.datei.name}>{x.datei.name}</p>
				<p class="text-stone-500">{kb(x.datei.size)}</p>
				<button
					type="button"
					class="absolute -top-2 -right-2 size-6 rounded-full bg-stone-800 text-white"
					aria-label="Entfernen"
					onclick={() => entfernen(i)}>×</button
				>
			</li>
		{/each}
	</ul>
{/if}
