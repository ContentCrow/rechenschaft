<script lang="ts">
	import { resolve } from '$app/paths';
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { formatEuro } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import type { Analyse } from '#lib/server/importRechnungen.js';

	type Vorschau = Analyse & { sitzung: string };
	let {
		vorschau,
		ergebnis,
		fehler
	}: {
		vorschau: Vorschau | null;
		ergebnis: { rechnungen: number; stornos: number; pdfs: number; nachgereicht: number } | null;
		fehler: string | null;
	} = $props();

	let dateien = $state<FileList | null>(null);
	let sitzung = $state('');
	let fortschritt = $state({ fertig: 0, gesamt: 0, fehler: [] as string[] });
	let laeuft = $state(false);
	let vorschauFormular: HTMLFormElement | undefined = $state();

	async function hochladen() {
		const liste = [...(dateien ?? [])];
		if (!liste.length) return;
		laeuft = true;
		sitzung = crypto.randomUUID();
		fortschritt = { fertig: 0, gesamt: liste.length, fehler: [] };
		for (const d of liste) {
			const antwort = await fetch(
				`/einstellungen/import/hochladen?sitzung=${sitzung}&name=${encodeURIComponent(d.name)}`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/octet-stream' },
					body: d
				}
			);
			if (!antwort.ok)
				fortschritt.fehler.push(
					`${d.name}: ${(await antwort.json().catch(() => ({ message: antwort.statusText }))).message}`
				);
			fortschritt.fertig++;
		}
		vorschauFormular?.requestSubmit();
	}
	const fertig =
		() =>
		async ({ update }: { update: () => Promise<void> }) => {
			await update();
			laeuft = false;
		};

	const aktionText: Record<string, [string, string]> = {
		neu: ['Neu', 'bg-teal-100 text-teal-800'],
		'pdf-nachreichen': ['PDF nachreichen', 'bg-sky-100 text-sky-800'],
		vorhanden: ['Vorhanden', 'bg-stone-100 text-stone-600'],
		uebersprungen: ['Übersprungen', 'bg-stone-100 text-stone-600'],
		fehler: ['Fehler', 'bg-red-100 text-red-800']
	};
	const anzahl = (a: string) => vorschau?.eintraege.filter((e) => e.aktion === a).length ?? 0;
	const importierbar = $derived(anzahl('neu') + anzahl('pdf-nachreichen'));
</script>

<section class="rounded-lg bg-white p-6 shadow-sm">
	<h2 class="ueberschrift-abschnitt">Rechnungen aus invoiz importieren</h2>
	<ol class="mt-2 list-inside list-decimal space-y-1 text-sm text-stone-600">
		<li>
			In invoiz: <b>Rechnungen</b> → Listenansicht → <b>Spalten</b> → <b>Alle Spalten auswählen</b>
			→ <b>Exportieren</b> (.xlsx).
		</li>
		<li>
			Die gesicherten <b>Rechnungs- und Storno-PDFs</b> dazulegen – Dateinamen egal, die Nummer wird aus
			dem PDF gelesen.
		</li>
		<li>
			Alles zusammen auswählen (Mehrfachauswahl) und hochladen. Erst die Vorschau, gespeichert wird
			nach Bestätigung.
		</li>
	</ol>
	<p class="mt-2 text-xs text-stone-500">
		Importierte Rechnungen sind Archivbelege: Das Original-PDF wird unverändert gespeichert und mit
		Prüfsumme gesichert. Kunden bitte vorher importieren – die Zuordnung erfolgt über die Kunden-Nr.
		im PDF, sonst über den Namen.
	</p>
	<div class="mt-4 flex flex-wrap items-center gap-3">
		<Ablagefeld
			klasse="w-full"
			accept=".xlsx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
			bind:dateien
			mehrere
			text="invoiz-Export (.xlsx) und Rechnungs-PDFs hierher ziehen"
			hinweis="Mehrere Dateien auf einmal möglich"
		/>
		<button
			type="button"
			disabled={laeuft || !dateien?.length}
			onclick={hochladen}
			class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
		>
			{laeuft
				? `Lade hoch … ${fortschritt.fertig} / ${fortschritt.gesamt}`
				: `${dateien?.length ?? 0} Dateien hochladen & prüfen`}
		</button>
	</div>
	{#if laeuft && fortschritt.gesamt}
		<div
			class="mt-3 h-2 w-full overflow-hidden rounded bg-stone-100"
			role="progressbar"
			aria-valuenow={fortschritt.fertig}
			aria-valuemax={fortschritt.gesamt}
		>
			<div
				class="h-full bg-teal-600 transition-all"
				style="width:{(fortschritt.fertig / fortschritt.gesamt) * 100}%"
			></div>
		</div>
	{/if}
	{#each fortschritt.fehler as f (f)}<Hinweis art="fehler" text={f} />{/each}
	{#if fehler}<Hinweis art="fehler" text={fehler} />{/if}
	<form
		method="POST"
		action={aktion('rechnungenVorschau')}
		use:enhance={fertig}
		bind:this={vorschauFormular}
		class="hidden"
	>
		<input type="hidden" name="sitzung" value={sitzung} />
	</form>
</section>

{#if ergebnis}
	<section class="rounded-lg bg-white p-6 shadow-sm">
		<p class="text-teal-800">
			✓ {ergebnis.rechnungen} Rechnungen und {ergebnis.stornos} Stornorechnungen importiert, {ergebnis.pdfs}
			PDFs archiviert{ergebnis.nachgereicht ? `, ${ergebnis.nachgereicht} ergänzt` : ''}.
		</p>
		<p class="mt-1 text-sm text-stone-600">
			Bei bezahlten Rechnungen ist das tatsächliche Zahlungsdatum unbekannt; es wurde vorläufig das
			Rechnungsdatum eingetragen.
		</p>
		<a href={resolve('/rechnungen')} class="mt-2 inline-block text-sm text-teal-700 underline"
			>Zur Rechnungsliste</a
		>
	</section>
{/if}

{#if vorschau}
	<section class="rounded-lg bg-white shadow-sm">
		<div class="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 p-6">
			<div>
				<h2 class="ueberschrift-abschnitt">Vorschau Rechnungsimport</h2>
				<p class="mt-1 text-sm text-stone-600">
					Tabelle: {vorschau.tabelle ?? '–'} · {vorschau.anzahlPdfs} PDFs ·
					<span class="text-teal-800">{anzahl('neu')} neu</span> · {anzahl('pdf-nachreichen')} PDF nachreichen
					· {anzahl('vorhanden')} vorhanden ·
					{anzahl('uebersprungen')} übersprungen ·
					<span class="text-red-700">{anzahl('fehler')} Fehler</span>
				</p>
				{#each vorschau.allgemein as a (a)}<p class="mt-1 text-sm text-amber-800">{a}</p>{/each}
				{#if vorschau.ungenutzt.length}
					<details class="mt-2 text-sm text-amber-800">
						<summary class="cursor-pointer"
							>{vorschau.ungenutzt.length} PDFs nicht zugeordnet</summary
						>
						<ul class="mt-1 list-inside list-disc">
							{#each vorschau.ungenutzt as u (u.datei)}<li>{u.datei}: {u.grund}</li>{/each}
						</ul>
					</details>
				{/if}
			</div>
			<form
				method="POST"
				action={aktion('rechnungenImportieren')}
				use:enhance={() => {
					laeuft = true;
					return fertig();
				}}
			>
				<input type="hidden" name="sitzung" value={vorschau.sitzung} />
				<button
					disabled={importierbar === 0 || laeuft}
					class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
				>
					{laeuft ? 'Importiere …' : `${importierbar} Rechnungen importieren`}
				</button>
			</form>
		</div>
		<div class="overflow-x-auto">
			<table class="w-full text-left text-sm">
				<thead class="border-b border-stone-200 text-stone-500">
					<tr>
						<th class="px-4 py-2 font-medium">Aktion</th>
						<th class="px-4 py-2 font-medium whitespace-nowrap">Nr.</th>
						<th class="px-4 py-2 font-medium">Status</th>
						<th class="px-4 py-2 font-medium">Kunde</th>
						<th class="px-4 py-2 font-medium whitespace-nowrap">Datum</th>
						<th class="px-4 py-2 text-right font-medium">Betrag</th>
						<th class="px-4 py-2 font-medium">PDF</th>
						<th class="px-4 py-2 font-medium">Hinweise</th>
					</tr>
				</thead>
				<tbody>
					{#each vorschau.eintraege as e (e.zeile.zeile)}
						{@const [t, k] = aktionText[e.aktion]}
						<tr class="border-b border-stone-100 align-top last:border-0">
							<td class="px-4 py-2"
								><span class="rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap {k}"
									>{t}</span
								></td
							>
							<td class="px-4 py-2 whitespace-nowrap tabular-nums">{e.nummer}</td>
							<td class="px-4 py-2">{e.zeile.statusRoh}</td>
							<td class="px-4 py-2"
								>{e.zeile.kunde}{#if e.kunde}<span class="block text-xs text-stone-500"
										>→ {e.kunde.nummer}</span
									>{/if}</td
							>
							<td class="px-4 py-2 whitespace-nowrap tabular-nums"
								>{formatDatum(e.zeile.rechnungsdatum)}</td
							>
							<td class="px-4 py-2 text-right whitespace-nowrap tabular-nums"
								>{formatEuro(e.zeile.bruttoCent)}</td
							>
							<td class="px-4 py-2 text-xs whitespace-nowrap"
								>{e.pdf ? '✓ Rechnung' : '–'}{#if e.stornoPdf}<br />✓ Storno {e.stornoPdf
										.nummer}{/if}</td
							>
							<td class="px-4 py-2 text-xs">
								{#each e.fehler as f (f)}<p class="text-red-700">{f}</p>{/each}
								{#each e.hinweise as h (h)}<p class="text-stone-500">{h}</p>{/each}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}
