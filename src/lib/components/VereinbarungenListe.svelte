<script lang="ts">
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import Status from '#lib/components/Status.svelte';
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
		kundeId = null,
		primaer = false
	}: {
		liste: V[];
		primaer?: boolean;
		/** Nur außerhalb der Kundenansicht nötig: Kunde, zu dem die Vereinbarung gehört. */
		kundeId?: number | null;
		kontakte: { id: number; name: string; nummer: string }[];
		fehler?: Record<string, string> | null;
	} = $props();
	let offen = $state<number | 'neu' | null>(null);
	const feld = 'mt-1 feld';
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
		class="grid gap-3 rounded-lg border border-linie bg-flaeche-2 p-4 sm:grid-cols-2"
	>
		{#if v}<input type="hidden" name="id" value={v.id} />{/if}
		{#if kundeId}<input type="hidden" name="kundeId" value={kundeId} />{/if}
		<label class="feld-label"
			>Gültig ab<input
				type="date"
				name="gueltigAb"
				required
				value={v?.gueltigAb ?? heuteIso()}
				class={feld}
			/></label
		>
		<label class="feld-label"
			>Gültig bis <span class="font-normal text-leise">(optional)</span><input
				type="date"
				name="gueltigBis"
				value={v?.gueltigBis ?? ''}
				class={feld}
			/></label
		>
		<label class="feld-label"
			>Stundensatz (€)<input
				name="stundensatz"
				inputmode="decimal"
				value={v?.stundensatzCent != null ? formatBetrag(v.stundensatzCent) : ''}
				placeholder="z. B. 70,00"
				class={feld}
			/></label
		>
		<label class="feld-label"
			>Rechnung an
			<select name="rechnungsempfaengerId" class="{feld} pr-9">
				<option value="">den Kunden selbst</option>
				{#each kontakte as k (k.id)}<option
						value={k.id}
						selected={v?.rechnungsempfaengerId === k.id}>{k.name} ({k.nummer})</option
					>{/each}
			</select>
		</label>
		<label class="feld-label"
			>Abrechnung
			<select name="rhythmus" class="{feld} pr-9">
				{#each Object.entries(RHYTHMEN) as [wert, r] (wert)}<option
						value={wert}
						selected={(v?.rhythmus ?? 'monatlich') === wert}>{r.titel}</option
					>{/each}
			</select>
		</label>
		<label class="feld-label"
			>Umfang<input
				name="umfang"
				value={v?.umfang ?? ''}
				placeholder="z. B. max. 10 Std./Monat, 6 Monate"
				class={feld}
			/></label
		>
		<label class="feld-label"
			>Zeitkontingent je Abrechnungszeitraum <span class="font-normal text-leise"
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
				class="mt-0.5 rounded border-linie-stark"
			/>
			<span
				><span class="font-semibold">Nicht gewerblich abgerechnet</span>
				<span class="block text-klein text-leise"
					>z. B. Minijob oder private Dienstleistung: keine Rechnungen, nichts davon in der EÜR. Das
					To-do zum Periodenende heißt dann „Stunden abrechnen“.</span
				></span
			>
		</label>
		<label class="text-sm font-semibold text-stone-700 sm:col-span-2"
			>Notiz<textarea name="notiz" rows="2" class={feld}>{v?.notiz ?? ''}</textarea></label
		>
		{#if fehler}<p class="text-sm text-rot sm:col-span-2">
				{Object.values(fehler).join(' ')}
			</p>{/if}
		<div class="flex flex-wrap gap-3 sm:col-span-2">
			<button class="whitespace-normal {primaer ? 'knopf-primaer' : 'knopf-sekundaer'}"
				>Vereinbarung speichern</button
			>
			<button type="button" class="knopf-sekundaer" onclick={() => (offen = null)}>Abbrechen</button
			>
		</div>
	</form>
{/snippet}

<section class="blatt p-4 md:p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 class="ueberschrift-abschnitt">
			Vereinbarungen <InfoTipp
				text="Eine neue Vereinbarung löst die bisherige ab dem Gültig-ab-Datum ab – die alte bleibt im Verlauf. Bei einem Abrechnungsrhythmus erscheint zum Periodenende ein To-do „Rechnung stellen“ (bzw. „Stunden abrechnen“)."
			/>
		</h2>
		{#if offen !== 'neu'}<button
				type="button"
				class={primaer && offen === null ? 'knopf-primaer' : 'knopf-sekundaer'}
				onclick={() => (offen = 'neu')}>Neue Vereinbarung</button
			>{/if}
	</div>
	{#if offen === 'neu'}<div class="mt-4">{@render formular(null)}</div>{/if}
	<ul class="mt-4 space-y-3">
		{#each liste as v (v.id)}
			<li
				class="rounded-lg border border-linie p-4 text-sm {v.aktiv
					? 'border-l-4 border-l-teal-700'
					: 'bg-flaeche-2'}"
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
						{#if v.aktiv}<Status text="Aktuell gültig" status={['laeuft', 'haken']} />
						{:else if v.zukuenftig}<Status text="Künftig" status={['ruht', 'uhr']} />
						{:else}<Status text="Abgelaufen" status={['ruht', 'archiv']} />{/if}
						<span class="ml-auto flex flex-wrap gap-2 text-klein">
							<button type="button" class="knopf-sekundaer" onclick={() => (offen = v.id)}
								>Bearbeiten</button
							>
							<form
								method="POST"
								action={aktion('vereinbarungLoeschen')}
								use:enhance={mitBestaetigung(
									'Vereinbarung löschen? Besser: neue Vereinbarung anlegen, dann bleibt der Verlauf erhalten.'
								)}
							>
								<input type="hidden" name="id" value={v.id} /><button class="knopf-gefahr"
									>Löschen</button
								>
							</form>
						</span>
					</div>
					<dl class="mt-2 grid gap-x-3 gap-y-1 wrap-anywhere sm:grid-cols-[8rem_1fr]">
						<dt class="text-leise">Stundensatz</dt>
						<dd>{v.stundensatzCent != null ? formatEuro(v.stundensatzCent) : '–'}</dd>
						<dt class="text-leise">Rechnung an</dt>
						<dd>{v.empfaengerName ?? 'Kunde selbst'}</dd>
						<dt class="text-leise">Abrechnung</dt>
						<dd>{RHYTHMEN[v.rhythmus].titel}</dd>
						{#if v.umfang}<dt class="text-leise">Umfang</dt>
							<dd>{v.umfang}</dd>{/if}
						{#if v.kontingentMinuten}<dt class="text-leise">Kontingent</dt>
							<dd>{formatDauer(v.kontingentMinuten)} Std. je Abrechnungszeitraum</dd>{/if}
						{#if !v.gewerblich}<dt class="text-leise">Art</dt>
							<dd class="text-klaeren">
								nicht gewerblich – keine Rechnungen, nicht in der EÜR
							</dd>{/if}
						{#if v.notiz}<dt class="text-leise">Notiz</dt>
							<dd class="whitespace-pre-line">{v.notiz}</dd>{/if}
					</dl>
				{/if}
			</li>
		{:else}
			<li class="text-sm text-leise">
				Noch keine Vereinbarung – z. B. Stundensatz, wer die Rechnung bekommt und wie oft
				abgerechnet wird.
			</li>
		{/each}
	</ul>
</section>
