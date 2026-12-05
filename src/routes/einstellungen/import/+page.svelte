<script lang="ts">
	import { resolve } from '$app/paths';
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { kundenName } from '#lib/domain/kunde.js';
	import RechnungsImport from '#lib/components/RechnungsImport.svelte';
	import EuerImport from '#lib/components/EuerImport.svelte';
	import VollExportImport from '#lib/components/VollExportImport.svelte';
	import TeilImport from '#lib/components/TeilImport.svelte';
	import WordImport from '#lib/components/WordImport.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let laeuft = $state(false);

	const vorschau = $derived(
		form && 'zeilen' in form && form.zeilen
			? {
					dateiname: form.dateiname ?? '',
					zeilen: form.zeilen,
					unbekannteSpalten: form.unbekannteSpalten ?? []
				}
			: null
	);
	const ergebnis = $derived(form && 'ergebnis' in form ? form.ergebnis : undefined);
	const importierbar = $derived(
		vorschau ? vorschau.zeilen.filter((z) => z.fehler.length === 0 && !z.vorhanden) : []
	);
	const statusText = (z: { fehler: string[]; vorhanden: boolean }) =>
		z.fehler.length ? 'Fehler' : z.vorhanden ? 'Vorhanden' : 'Neu';
	const statusKlasse = (z: { fehler: string[]; vorhanden: boolean }) =>
		z.fehler.length
			? 'bg-red-100 text-red-800'
			: z.vorhanden
				? 'bg-stone-100 text-stone-600'
				: 'bg-teal-100 text-teal-800';
	const mitLaden = () => {
		laeuft = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			laeuft = false;
		};
	};
</script>

<svelte:head><title>Import · Rechenschaft</title></svelte:head>

<div class="mx-auto max-w-5xl space-y-10">
	<nav class="flex flex-wrap gap-2 text-sm" aria-label="Bereiche">
		<a href="#rechenschaft" class="rounded-full bg-white px-4 py-2 shadow-sm hover:bg-stone-50"
			>Rechenschaft: Export & Import</a
		>
		<a href="#fremd" class="rounded-full bg-white px-4 py-2 shadow-sm hover:bg-stone-50"
			>Aus invoiz, EÜR-Tabelle & Word übernehmen</a
		>
	</nav>

	<div id="rechenschaft" class="scroll-mt-24 space-y-6">
		<header class="border-b-2 border-teal-700 pb-2">
			<h2 class="text-2xl font-semibold">Rechenschaft: Export & Import</h2>
			<p class="mt-1 text-sm text-stone-600">
				Eigenes Format – für Umzug und Sicherung zwischen Rechenschaft-Instanzen sowie für Daten aus
				anderen Programmen über die Importvorlage.
			</p>
		</header>
		<VollExportImport
			vorschau={form && 'vollVorschau' in form ? (form.vollVorschau ?? null) : null}
			ergebnis={form && 'vollErgebnis' in form ? (form.vollErgebnis ?? null) : null}
			fehler={form && 'vollFehler' in form ? (form.vollFehler ?? null) : null}
		/>
		<TeilImport
			vorschau={form && 'teilVorschau' in form ? (form.teilVorschau ?? null) : null}
			ergebnis={form && 'teilErgebnis' in form ? (form.teilErgebnis ?? null) : null}
			fehler={form && 'teilFehler' in form ? (form.teilFehler ?? null) : null}
		/>
	</div>

	<div id="fremd" class="scroll-mt-24 space-y-6">
		<header class="border-b-2 border-stone-400 pb-2">
			<h2 class="text-2xl font-semibold">Aus invoiz, EÜR-Tabelle & Word übernehmen</h2>
			<p class="mt-1 text-sm text-stone-600">
				Einmalige Übernahme der bisherigen Daten: Kunden- und Rechnungslisten aus invoiz (mit
				Original-PDFs) sowie Ausgaben, Finanzierungen und Zahlungsdaten aus der EÜR-Excel-Tabelle.
			</p>
		</header>
		<section class="rounded-lg bg-white p-6 shadow-sm">
			<h2 class="ueberschrift-abschnitt">Kunden aus invoiz importieren</h2>
			<ol class="mt-2 list-inside list-decimal space-y-1 text-sm text-stone-600">
				<li>
					In invoiz: <b>Kunden</b> → <b>Spalten</b> → <b>Alle Spalten auswählen</b> (mehr Daten im Export).
				</li>
				<li><b>Exportieren</b> klicken und die <b>.xlsx</b>-Datei speichern.</li>
				<li>
					Hier hochladen. Du siehst zuerst eine Vorschau – gespeichert wird erst nach Bestätigung.
				</li>
			</ol>
			<form
				method="POST"
				action={aktion('vorschau')}
				enctype="multipart/form-data"
				use:enhance={mitLaden}
				class="mt-4"
			>
				<div class="flex flex-wrap items-center gap-3">
					<Ablagefeld
						klasse="w-full"
						name="datei"
						accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
						required
						text="Kundenliste (.xlsx) hierher ziehen"
					/>
					<button
						disabled={laeuft}
						class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
						>{laeuft ? 'Wird gelesen …' : 'Vorschau anzeigen'}</button
					>
				</div>
				{#if form && 'fehler' in form && !('ergebnis' in form)}<Hinweis
						art="fehler"
						text={form.fehler}
					/>{/if}
			</form>
		</section>

		{#if ergebnis}
			<section class="rounded-lg bg-white p-6 shadow-sm">
				<p class="text-teal-800">
					✓ {ergebnis.angelegt} Kunden importiert{ergebnis.uebersprungen
						? `, ${ergebnis.uebersprungen} bereits vorhandene übersprungen`
						: ''}.
				</p>
				<a href={resolve('/kunden')} class="mt-2 inline-block text-sm text-teal-700 underline"
					>Zur Kundenliste</a
				>
			</section>
		{/if}

		{#if vorschau}
			<section class="rounded-lg bg-white shadow-sm">
				<div class="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 p-6">
					<div>
						<h2 class="ueberschrift-abschnitt">Vorschau: {vorschau.dateiname}</h2>
						<p class="mt-1 text-sm text-stone-600">
							{vorschau.zeilen.length} Zeilen ·
							<span class="text-teal-800">{importierbar.length} neu</span>
							·
							{vorschau.zeilen.filter((z) => z.vorhanden).length} vorhanden (werden übersprungen) ·
							<span class="text-red-700"
								>{vorschau.zeilen.filter((z) => z.fehler.length).length} fehlerhaft</span
							>
						</p>
						{#if vorschau.unbekannteSpalten.length}<p class="mt-1 text-xs text-stone-500">
								Nicht übernommene Spalten: {vorschau.unbekannteSpalten.join(', ')}
							</p>{/if}
						<p class="mt-1 text-xs text-stone-500">
							Firmennamen enthalten in invoiz oft den Ansprechpartner. Den kannst du danach im
							Kunden ins Feld „Namenszusatz“ verschieben.
						</p>
					</div>
					<form method="POST" action={aktion('importieren')} use:enhance={mitLaden}>
						<input
							type="hidden"
							name="daten"
							value={JSON.stringify(importierbar.map((z) => z.werte))}
						/>
						<button
							disabled={importierbar.length === 0 || laeuft}
							class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
							>{importierbar.length} Kunden importieren</button
						>
					</form>
				</div>
				<div class="overflow-x-auto">
					<table class="w-full text-left text-sm">
						<thead class="border-b border-stone-200 text-stone-500">
							<tr>
								<th class="px-4 py-2 font-medium">Status</th>
								<th class="px-4 py-2 font-medium whitespace-nowrap">Nr.</th>
								<th class="px-4 py-2 font-medium">Typ</th>
								<th class="px-4 py-2 font-medium">Name</th>
								<th class="px-4 py-2 font-medium">Adresse</th>
								<th class="px-4 py-2 font-medium">Kontakt</th>
								<th class="px-4 py-2 font-medium">Hinweise</th>
							</tr>
						</thead>
						<tbody>
							{#each vorschau.zeilen as z (z.zeile)}
								<tr class="border-b border-stone-100 align-top last:border-0">
									<td class="px-4 py-2"
										><span class="rounded-full px-2 py-0.5 text-xs font-medium {statusKlasse(z)}"
											>{statusText(z)}</span
										></td
									>
									<td class="px-4 py-2 whitespace-nowrap tabular-nums">{z.werte.nummer}</td>
									<td class="px-4 py-2">{z.werte.typ === 'firma' ? 'Firma' : 'Privat'}</td>
									<td class="px-4 py-2">{kundenName(z.werte)}</td>
									<td class="px-4 py-2">{z.werte.strasse}<br />{z.werte.plz} {z.werte.ort}</td>
									<td class="px-4 py-2">{z.werte.email}<br />{z.werte.telefon}</td>
									<td class="px-4 py-2 text-xs">
										{#each z.fehler as f (f)}<p class="text-red-700">{f}</p>{/each}
										{#each z.hinweise as h (h)}<p class="text-stone-500">{h}</p>{/each}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}

		<RechnungsImport
			vorschau={form && 'rechnungsVorschau' in form ? (form.rechnungsVorschau ?? null) : null}
			ergebnis={form && 'rechnungsErgebnis' in form ? (form.rechnungsErgebnis ?? null) : null}
			fehler={form && 'rechnungsFehler' in form ? (form.rechnungsFehler ?? null) : null}
		/>

		<EuerImport
			vorschau={form && 'euerVorschau' in form ? (form.euerVorschau ?? null) : null}
			ergebnis={form && 'euerErgebnis' in form ? (form.euerErgebnis ?? null) : null}
			fehler={form && 'euerFehler' in form ? (form.euerFehler ?? null) : null}
		/>

		<WordImport
			vorschau={form && 'wordVorschau' in form ? (form.wordVorschau ?? null) : null}
			ergebnis={form && 'wordErgebnis' in form ? (form.wordErgebnis ?? null) : null}
			fehler={form && 'wordFehler' in form ? (form.wordFehler ?? null) : null}
		/>
	</div>
</div>
