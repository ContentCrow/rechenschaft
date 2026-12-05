<script lang="ts">
	import { resolve } from '$app/paths';
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { ladeInTeilenHoch } from '#lib/hochladen.js';
	import type { TeilImportAnalyse } from '#lib/server/teilimport.js';

	let {
		vorschau,
		ergebnis,
		fehler
	}: {
		vorschau: (TeilImportAnalyse & { sitzung: string }) | null;
		ergebnis: Record<string, number> | null;
		fehler: string | null;
	} = $props();

	let datei = $state<FileList | null>(null);
	let sitzung = $state('');
	let fortschritt = $state(0);
	let laeuft = $state(false);
	let uploadFehler = $state('');
	let vorschauFormular: HTMLFormElement | undefined = $state();

	async function hochladen() {
		const d = datei?.[0];
		if (!d) return;
		laeuft = true;
		uploadFehler = '';
		sitzung = crypto.randomUUID();
		const f = await ladeInTeilenHoch(d, sitzung, (x) => (fortschritt = x));
		if (f) {
			uploadFehler = f;
			laeuft = false;
			return;
		}
		vorschauFormular?.requestSubmit();
	}
	const fertig =
		() =>
		async ({ update }: { update: () => Promise<void> }) => {
			await update();
			laeuft = false;
		};
	const zahl = (t: TeilImportAnalyse['tabellen'][number], a: string) =>
		t.eintraege.filter((e) => e.aktion === a).length;
	const neuGesamt = $derived(
		vorschau ? vorschau.tabellen.reduce((s, t) => s + zahl(t, 'neu'), 0) : 0
	);
	const marke: Record<string, string> = {
		neu: 'bg-teal-100 text-teal-800',
		vorhanden: 'bg-stone-100 text-stone-600',
		fehler: 'bg-red-100 text-red-800'
	};
</script>

<section class="rounded-lg bg-white p-6 shadow-sm" id="teilimport">
	<h2 class="ueberschrift-abschnitt">Rechenschaft-Teilimport (Importvorlage)</h2>
	<p class="mt-1 text-sm text-stone-600">
		Für Daten aus anderen Programmen – ergänzt die vorhandenen Daten.
	</p>
	<ol class="mt-2 list-inside list-decimal space-y-1 text-sm text-stone-600">
		<li>
			<a href={resolve('/einstellungen/import/vorlage')} download class="text-teal-700 underline"
				>Importvorlage herunterladen</a
			>
			– leere CSV-Tabellen (Kunden, Artikel, Rechnungen, Positionen, Zahlungen, Ausgaben, Anlagen, Finanzierungen),
			Beispiele und eine <b>ANLEITUNG.md</b> mit allen Spalten und den Regeln für Dateinamen der Belege.
		</li>
		<li>
			Tabellen befüllen – von Hand oder mit einem KI-Assistenten: Anleitung und Vorlage mitgeben und
			die Daten aus dem alten Programm einfügen lassen. Belege in die Ordner legen.
		</li>
		<li>
			Alles als ZIP packen und hier hochladen. Vorhandenes (gleiche Nummer) wird übersprungen.
		</li>
	</ol>
	<div class="mt-4 flex flex-wrap items-center gap-3">
		<Ablagefeld
			klasse="w-full"
			accept=".zip,application/zip"
			bind:dateien={datei}
			text="ZIP-Datei hierher ziehen"
		/>
		<button
			type="button"
			disabled={laeuft || !datei?.length}
			onclick={hochladen}
			class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
		>
			{laeuft ? `Lade hoch … ${Math.round(fortschritt * 100)} %` : 'Hochladen & prüfen'}
		</button>
	</div>
	{#if uploadFehler}<Hinweis art="fehler" text={uploadFehler} />{/if}
	{#if fehler}<Hinweis art="fehler" text={fehler} />{/if}
	<form
		method="POST"
		action={aktion('teilVorschau')}
		use:enhance={fertig}
		bind:this={vorschauFormular}
		class="hidden"
	>
		<input type="hidden" name="sitzung" value={sitzung} />
	</form>

	{#if ergebnis}
		<p class="mt-4 rounded bg-teal-50 p-3 text-sm text-teal-900">
			✓ Übernommen: {Object.entries(ergebnis)
				.map(([k, v]) => `${v} ${k}`)
				.join(', ') || 'nichts Neues'}.
		</p>
	{:else if vorschau}
		<div class="mt-4 space-y-4 text-sm">
			{#each vorschau.allgemein as a (a)}<p class="text-amber-800">{a}</p>{/each}
			{#each vorschau.tabellen as t (t.name)}
				<details class="rounded-lg border border-stone-200 p-3" open={zahl(t, 'fehler') > 0}>
					<summary class="cursor-pointer">
						<b>{t.name}</b>
						<span class="ml-2 text-stone-600"
							>{zahl(t, 'neu')} neu · {zahl(t, 'vorhanden')} vorhanden ·
							<span class={zahl(t, 'fehler') ? 'text-red-700' : ''}>{zahl(t, 'fehler')} Fehler</span
							></span
						>
					</summary>
					<table class="mt-2 w-full">
						<tbody>
							{#each t.eintraege as e (e.zeile)}
								<tr class="border-t border-stone-100 align-top">
									<td class="w-24 py-1"
										><span class="rounded-full px-2 py-0.5 text-xs {marke[e.aktion]}"
											>{e.aktion}</span
										></td
									>
									<td class="w-14 py-1 text-xs text-stone-500">Z. {e.zeile}</td>
									<td class="py-1">{e.text}</td>
									<td class="py-1 text-xs">
										{#each e.belege as b (b)}<span class="block text-stone-500">📎 {b}</span>{/each}
										{#each e.fehler as f (f)}<span class="block text-red-700">{f}</span>{/each}
										{#each e.hinweise as h (h)}<span class="block text-amber-800">{h}</span>{/each}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</details>
			{/each}
			{#if vorschau.ungenutzt.length}
				<p class="text-amber-800">
					Nicht zugeordnete Dateien ({vorschau.ungenutzt.length}): {vorschau.ungenutzt.join(', ')}
				</p>
			{/if}
			<form
				method="POST"
				action={aktion('teilImportieren')}
				use:enhance={() => {
					laeuft = true;
					return fertig();
				}}
			>
				<input type="hidden" name="sitzung" value={vorschau.sitzung} />
				<button
					disabled={!vorschau.ok || neuGesamt === 0 || laeuft}
					class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
					>{laeuft ? 'Importiere …' : `${neuGesamt} Einträge übernehmen`}</button
				>
				{#if !vorschau.ok}<span class="ml-3 text-red-700"
						>Bitte erst die Fehler in den Dateien beheben.</span
					>{/if}
			</form>
		</div>
	{/if}
</section>
