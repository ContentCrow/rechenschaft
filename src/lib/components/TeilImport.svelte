<script lang="ts">
	import { resolve } from '$app/paths';
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import Status from '#lib/components/Status.svelte';
	import type { Status as Aussehen } from '#lib/domain/status.js';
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
	const marke: Record<string, [string, Aussehen]> = {
		neu: ['Neu', ['laeuft', 'plus']],
		vorhanden: ['Vorhanden', ['ruht', 'haken']],
		fehler: ['Fehler', ['rot', 'dreieck']]
	};
</script>

<section class="blatt p-4 md:p-6" id="teilimport">
	<h2 class="ueberschrift-abschnitt">Rechenschaft-Teilimport (Importvorlage)</h2>
	<p class="mt-1 text-sm text-leise">
		Für Daten aus anderen Programmen – ergänzt die vorhandenen Daten.
	</p>
	<ol class="mt-2 list-inside list-decimal space-y-1 text-sm text-leise">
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
			class="knopf-sekundaer"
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
		<p class="mt-4 rounded-md bg-stein p-3 text-sm text-stein-text">
			✓ Übernommen: {Object.entries(ergebnis)
				.map(([k, v]) => `${v} ${k}`)
				.join(', ') || 'nichts Neues'}.
		</p>
	{:else if vorschau}
		<div class="mt-4 space-y-4 text-sm">
			{#each vorschau.allgemein as a (a)}<p class="text-klaeren">{a}</p>{/each}
			{#each vorschau.tabellen as t (t.name)}
				<details class="rounded-lg border border-linie p-3" open={zahl(t, 'fehler') > 0}>
					<summary class="cursor-pointer">
						<b>{t.name}</b>
						<span class="ml-2 text-leise"
							>{zahl(t, 'neu')} neu · {zahl(t, 'vorhanden')} vorhanden ·
							<span class={zahl(t, 'fehler') ? 'text-rot' : ''}>{zahl(t, 'fehler')} Fehler</span
							></span
						>
					</summary>
					<div class="mt-2 overflow-x-auto">
						<table class="kontotabelle">
							<tbody>
								{#each t.eintraege as e (e.zeile)}
									{@const [text, stand] = marke[e.aktion]}
									<tr class="border-t border-linie align-top">
										<td class="w-32 py-1"><Status {text} status={stand} /></td>
										<td class="w-14 py-1 text-klein text-leise">Z. {e.zeile}</td>
										<td class="py-1">{e.text}</td>
										<td class="py-1 text-klein">
											{#each e.belege as b (b)}<span class="block text-leise">📎 {b}</span>{/each}
											{#each e.fehler as f (f)}<span class="block text-rot">{f}</span>{/each}
											{#each e.hinweise as h (h)}<span class="block text-klaeren">{h}</span>{/each}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</details>
			{/each}
			{#if vorschau.ungenutzt.length}
				<p class="text-klaeren">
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
				<button disabled={!vorschau.ok || neuGesamt === 0 || laeuft} class="knopf-primaer"
					>{laeuft ? 'Importiere …' : `${neuGesamt} Einträge übernehmen`}</button
				>
				{#if !vorschau.ok}<span class="ml-3 text-rot"
						>Bitte erst die Fehler in den Dateien beheben.</span
					>{/if}
			</form>
		</div>
	{/if}
</section>
