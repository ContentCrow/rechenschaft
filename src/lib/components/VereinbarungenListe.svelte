<script lang="ts">
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { formatDatum, heuteIso } from '#lib/domain/datum.js';
	import { formatBetrag, formatEuro } from '#lib/domain/geld.js';
	import { RHYTHMEN, type Rhythmus } from '#lib/domain/vereinbarung.js';
	import { formatDauer } from '#lib/domain/zeit.js';

	type V = {
		id: number;
		gueltigAb: string;
		gueltigBis: string | null;
		endeEffektiv: string | null;
		stundensatzCent: number | null;
		rechnungsempfaengerId: number | null;
		empfaengerName: string | null;
		rhythmus: Rhythmus;
		umfang: string;
		notiz: string;
		kontingentMinuten: number | null;
		gewerblich: boolean;
		aktiv: boolean;
		zukuenftig: boolean;
	};
	let {
		liste,
		kontakte,
		fehler = null,
		kundeId = null
	}: {
		liste: V[];
		/** Nur außerhalb der Kundenansicht nötig: Kunde, zu dem die Vereinbarung gehört. */
		kundeId?: number | null;
		kontakte: { id: number; name: string; nummer: string }[];
		fehler?: Record<string, string> | null;
	} = $props();
	let offen = $state<number | 'neu' | null>(null);
	const feld = 'mt-1 w-full rounded-md border-stone-300 text-sm';
	const fertig =
		() =>
		async ({ update, result }: { update: () => Promise<void>; result: { type: string } }) => {
			await update();
			if (result.type === 'success') offen = null;
		};
</script>

{#snippet formular(v: V | null)}
	<form
		method="POST"
		action={aktion('vereinbarungSpeichern')}
		use:enhance={fertig}
		class="grid gap-3 rounded-lg border border-teal-200 bg-teal-50/40 p-4 sm:grid-cols-2"
	>
		{#if v}<input type="hidden" name="id" value={v.id} />{/if}
		{#if kundeId}<input type="hidden" name="kundeId" value={kundeId} />{/if}
		<label class="text-sm font-medium text-stone-700"
			>Gültig ab<input
				type="date"
				name="gueltigAb"
				required
				value={v?.gueltigAb ?? heuteIso()}
				class={feld}
			/></label
		>
		<label class="text-sm font-medium text-stone-700"
			>Gültig bis <span class="font-normal text-stone-500">(optional)</span><input
				type="date"
				name="gueltigBis"
				value={v?.gueltigBis ?? ''}
				class={feld}
			/></label
		>
		<label class="text-sm font-medium text-stone-700"
			>Stundensatz (€)<input
				name="stundensatz"
				inputmode="decimal"
				value={v?.stundensatzCent != null ? formatBetrag(v.stundensatzCent) : ''}
				placeholder="z. B. 70,00"
				class={feld}
			/></label
		>
		<label class="text-sm font-medium text-stone-700"
			>Rechnung an
			<select name="rechnungsempfaengerId" class={feld}>
				<option value="">den Kunden selbst</option>
				{#each kontakte as k (k.id)}<option
						value={k.id}
						selected={v?.rechnungsempfaengerId === k.id}>{k.name} ({k.nummer})</option
					>{/each}
			</select>
		</label>
		<label class="text-sm font-medium text-stone-700"
			>Abrechnung
			<select name="rhythmus" class={feld}>
				{#each Object.entries(RHYTHMEN) as [wert, r] (wert)}<option
						value={wert}
						selected={(v?.rhythmus ?? 'monatlich') === wert}>{r.titel}</option
					>{/each}
			</select>
		</label>
		<label class="text-sm font-medium text-stone-700"
			>Umfang<input
				name="umfang"
				value={v?.umfang ?? ''}
				placeholder="z. B. max. 10 Std./Monat, 6 Monate"
				class={feld}
			/></label
		>
		<label class="text-sm font-medium text-stone-700"
			>Zeitkontingent je Abrechnungszeitraum <span class="font-normal text-stone-500"
				>(optional, Std.)</span
			>
			<InfoTipp text="Erfasste Zeiten werden dagegen gerechnet." /><input
				name="kontingent"
				value={formatDauer(v?.kontingentMinuten)}
				placeholder="z. B. 10:00"
				inputmode="decimal"
				class={feld}
			/></label
		>
		<label class="flex items-start gap-2 self-center text-sm text-stone-700">
			<input
				type="checkbox"
				name="nichtGewerblich"
				checked={v ? !v.gewerblich : false}
				class="mt-0.5 rounded border-stone-300"
			/>
			<span
				><span class="font-medium">Nicht gewerblich abgerechnet</span>
				<span class="block text-xs text-stone-500"
					>z. B. Minijob oder private Dienstleistung: keine Rechnungen, nichts davon in der EÜR. Das
					To-do zum Periodenende heißt dann „Stunden abrechnen“.</span
				></span
			>
		</label>
		<label class="text-sm font-medium text-stone-700 sm:col-span-2"
			>Notiz<textarea name="notiz" rows="2" class={feld}>{v?.notiz ?? ''}</textarea></label
		>
		{#if fehler}<p class="text-sm text-red-700 sm:col-span-2">
				{Object.values(fehler).join(' ')}
			</p>{/if}
		<div class="flex gap-3 sm:col-span-2">
			<button class="knopf-primaer">Speichern</button>
			<button type="button" class="text-sm text-stone-600" onclick={() => (offen = null)}
				>Abbrechen</button
			>
		</div>
	</form>
{/snippet}

<section class="rounded-lg bg-white p-6 shadow-sm">
	<div class="flex items-center justify-between gap-3">
		<h2 class="ueberschrift-abschnitt">
			Vereinbarungen <InfoTipp
				text="Eine neue Vereinbarung löst die bisherige ab dem Gültig-ab-Datum ab – die alte bleibt im Verlauf. Bei einem Abrechnungsrhythmus erscheint zum Periodenende ein To-do „Rechnung stellen“ (bzw. „Stunden abrechnen“)."
			/>
		</h2>
		{#if offen !== 'neu'}<button
				type="button"
				class="rounded-full border border-stone-300 px-4 py-1.5 text-sm hover:border-stone-400 hover:bg-stone-100"
				onclick={() => (offen = 'neu')}>+ Neue Vereinbarung</button
			>{/if}
	</div>
	{#if offen === 'neu'}<div class="mt-4">{@render formular(null)}</div>{/if}
	<ul class="mt-4 space-y-3">
		{#each liste as v (v.id)}
			<li
				class="rounded-lg border p-4 text-sm {v.aktiv
					? 'border-teal-600 bg-teal-50'
					: 'border-stone-200'} {!v.aktiv && !v.zukuenftig ? 'opacity-70' : ''}"
			>
				{#if offen === v.id}
					{@render formular(v)}
				{:else}
					<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
						<span class="font-semibold tabular-nums"
							>{formatDatum(v.gueltigAb)} – {v.endeEffektiv
								? formatDatum(v.endeEffektiv)
								: 'offen'}</span
						>
						{#if v.aktiv}<span class="rounded-full bg-teal-700 px-2 py-0.5 text-xs text-white"
								>aktuell gültig</span
							>
						{:else if v.zukuenftig}<span
								class="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">künftig</span
							>
						{:else}<span class="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600"
								>abgelaufen</span
							>{/if}
						<span class="ml-auto flex gap-3 text-xs">
							<button
								type="button"
								class="text-teal-700 hover:underline"
								onclick={() => (offen = v.id)}>Bearbeiten</button
							>
							<form
								method="POST"
								action={aktion('vereinbarungLoeschen')}
								use:enhance={mitBestaetigung(
									'Vereinbarung löschen? Besser: neue Vereinbarung anlegen, dann bleibt der Verlauf erhalten.'
								)}
							>
								<input type="hidden" name="id" value={v.id} /><button
									class="text-red-700 hover:underline">Löschen</button
								>
							</form>
						</span>
					</div>
					<dl class="mt-2 grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1">
						<dt class="text-stone-500">Stundensatz</dt>
						<dd>{v.stundensatzCent != null ? formatEuro(v.stundensatzCent) : '–'}</dd>
						<dt class="text-stone-500">Rechnung an</dt>
						<dd>{v.empfaengerName ?? 'Kunde selbst'}</dd>
						<dt class="text-stone-500">Abrechnung</dt>
						<dd>{RHYTHMEN[v.rhythmus].titel}</dd>
						{#if v.umfang}<dt class="text-stone-500">Umfang</dt>
							<dd>{v.umfang}</dd>{/if}
						{#if v.kontingentMinuten}<dt class="text-stone-500">Kontingent</dt>
							<dd>{formatDauer(v.kontingentMinuten)} Std. je Abrechnungszeitraum</dd>{/if}
						{#if !v.gewerblich}<dt class="text-stone-500">Art</dt>
							<dd class="text-amber-800">
								nicht gewerblich – keine Rechnungen, nicht in der EÜR
							</dd>{/if}
						{#if v.notiz}<dt class="text-stone-500">Notiz</dt>
							<dd class="whitespace-pre-line">{v.notiz}</dd>{/if}
					</dl>
				{/if}
			</li>
		{:else}
			<li class="text-sm text-stone-500">
				Noch keine Vereinbarung – z. B. Stundensatz, wer die Rechnung bekommt und wie oft
				abgerechnet wird.
			</li>
		{/each}
	</ul>
</section>
