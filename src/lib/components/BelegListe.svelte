<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import ERechnungAnsicht from '#lib/components/ERechnungAnsicht.svelte';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import type { ERechnungFund } from '#lib/domain/erechnung.js';

	type Beleg = { id: number; originalName: string; mime: string; groesse: number };
	let {
		belege,
		entfernbar = true,
		erechnungen = {}
	}: {
		belege: Beleg[];
		entfernbar?: boolean;
		erechnungen?: Record<number, ERechnungFund>;
	} = $props();
	let auswahl = $state<number | null>(null);
	/** Bei ZUGFeRD-PDFs: Daten statt PDF anzeigen */
	let datenAnsicht = $state(false);
	const aktiv = $derived(belege.find((b) => b.id === auswahl) ?? belege[0] ?? null);
	const kb = (b: number) => `${Math.max(1, Math.round(b / 1024))} KB`;
</script>

<section class="rounded-lg bg-white p-6 shadow-sm">
	<h2 class="ueberschrift-abschnitt">
		Belege
		{#if Object.keys(erechnungen).length}<InfoTipp
				text="E-Rechnungen (XRechnung als XML, ZUGFeRD/Factur-X als PDF mit eingebettetem XML) werden unverändert archiviert. Die Datenansicht ist eine Lesehilfe aus dem XML; eine Prüfung gegen die offiziellen Regeln (Validierung) findet nicht statt."
			/>{/if}
	</h2>
	{#if belege.length === 0}
		<p class="mt-2 text-sm text-stone-500">Noch kein Beleg hinterlegt.</p>
	{:else}
		<ul class="mt-3 divide-y divide-stone-100 text-sm">
			{#each belege as b (b.id)}
				<li class="flex items-center gap-3 py-2">
					<button
						type="button"
						class="flex-1 truncate text-left hover:underline {aktiv?.id === b.id
							? 'font-medium text-teal-800'
							: ''}"
						onclick={() => {
							auswahl = b.id;
							datenAnsicht = false;
						}}
						>📎 {b.originalName}{#if erechnungen[b.id] && 'rechnung' in erechnungen[b.id]}<span
								class="ml-2 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-normal text-teal-800"
								>E-Rechnung</span
							>{/if}</button
					>
					<span class="text-xs text-stone-500">{kb(b.groesse)}</span>
					{#if b.mime !== 'application/xml'}
						<a
							href={resolve(`dateien/${b.id}`)}
							target="_blank"
							rel="noopener"
							class="text-teal-700 underline">Öffnen</a
						>
					{/if}
					<a href={resolve(`dateien/${b.id}?download=1`)} download class="text-teal-700 underline"
						>Herunterladen</a
					>
					{#if entfernbar}
						<form
							method="POST"
							action={aktion('belegEntfernen')}
							use:enhance={mitBestaetigung(
								`Beleg „${b.originalName}“ entfernen? Belege unterliegen der Aufbewahrungspflicht – nur falsch zugeordnete Dateien entfernen.`
							)}
						>
							<input type="hidden" name="dateiId" value={b.id} />
							<button class="text-red-700 hover:underline">Entfernen</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
		{#if aktiv}
			{@const fund = erechnungen[aktiv.id]}
			<div class="mt-4 space-y-3">
				{#if fund && 'fehler' in fund}
					<p class="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
						{fund.quelle === 'pdf' ? `Eingebettetes XML (${fund.anhang})` : 'XML'} nicht lesbar: {fund.fehler}
					</p>
				{/if}
				{#if fund && 'rechnung' in fund && aktiv.mime === 'application/pdf'}
					<div class="flex w-fit rounded-full border border-stone-300 p-0.5 text-sm" role="group">
						<button
							type="button"
							class="rounded-full px-3 py-1 {!datenAnsicht
								? 'bg-teal-700 text-white'
								: 'text-stone-600'}"
							aria-pressed={!datenAnsicht}
							onclick={() => (datenAnsicht = false)}>PDF</button
						>
						<button
							type="button"
							class="rounded-full px-3 py-1 {datenAnsicht
								? 'bg-teal-700 text-white'
								: 'text-stone-600'}"
							aria-pressed={datenAnsicht}
							onclick={() => (datenAnsicht = true)}>E-Rechnungsdaten</button
						>
					</div>
				{/if}
				{#if fund && 'rechnung' in fund && (aktiv.mime === 'application/xml' || datenAnsicht)}
					<ERechnungAnsicht r={fund.rechnung} />
				{:else if aktiv.mime === 'application/xml'}
					<p class="text-sm text-stone-600">XML-Datei – über „Herunterladen“ öffnen.</p>
				{:else if aktiv.mime === 'application/pdf'}
					<iframe
						src="/dateien/{aktiv.id}"
						title={aktiv.originalName}
						class="h-[70vh] w-full rounded border border-stone-200"
					></iframe>
				{:else}
					<img
						src="/dateien/{aktiv.id}"
						alt={aktiv.originalName}
						class="max-h-[70vh] rounded border border-stone-200"
					/>
				{/if}
			</div>
		{/if}
	{/if}
</section>
