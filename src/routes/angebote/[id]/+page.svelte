<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import AngebotStatus from '#lib/components/AngebotStatus.svelte';
	import RechnungsDokument from '#lib/components/RechnungsDokument.svelte';
	import { formatDatum } from '#lib/domain/datum.js';
	import { formatEuro } from '#lib/domain/geld.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const a = $derived(data.angebot);
	const entwurf = $derived(a.status === 'entwurf');
	const titel = $derived(a.nummer ? `Angebot ${a.nummer}` : 'Angebotsentwurf');
	let annahmeDialog: HTMLDialogElement | undefined = $state();
	let ablehnungDialog: HTMLDialogElement | undefined = $state();
	let rechnungWahl = $state('neu');
	const knopf = 'rounded-full px-4 py-2 text-sm font-medium';
	const schliessenBeiErfolg =
		(d: () => HTMLDialogElement | undefined) =>
		() =>
		async ({ update, result }: { update: () => Promise<void>; result: { type: string } }) => {
			await update();
			if (result.type === 'success' || result.type === 'redirect') d()?.close();
		};
</script>

<svelte:head><title>{titel} · Rechenschaft</title></svelte:head>

<Kopfzeile {titel} pfad={[{ label: 'Angebote', href: '/angebote' }]}>
	{#snippet aktionen()}
		{#if entwurf}
			<form
				method="POST"
				action={aktion('loeschen')}
				use:enhance={mitBestaetigung('Entwurf endgültig löschen?')}
			>
				<button class="{knopf} text-red-700 hover:bg-red-50">Entwurf löschen</button>
			</form>
			<a
				href={resolve(`angebote/${a.id}/pdf?anzeigen=1`)}
				data-sveltekit-reload
				target="_blank"
				rel="noopener"
				class="{knopf} border border-stone-300 hover:bg-stone-50">Vorschau-PDF</a
			>
			<a
				href={resolve(`angebote/${a.id}/bearbeiten`)}
				class="{knopf} border border-stone-300 hover:bg-stone-50">Bearbeiten</a
			>
			<form method="POST" action={aktion('abschliessen')} use:enhance>
				<button
					class="{knopf} bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
					disabled={!data.pruefung?.ok}
					title={data.pruefung?.ok ? 'Nummer vergeben und einfrieren' : 'Erst die Hinweise beheben'}
					>Abschließen</button
				>
			</form>
		{:else}
			<a
				href={resolve(`angebote/${a.id}/pdf?anzeigen=1`)}
				data-sveltekit-reload
				target="_blank"
				rel="noopener"
				class="{knopf} border border-stone-300 hover:bg-stone-50">Ansehen</a
			>
			<a
				href={resolve(`angebote/${a.id}/pdf`)}
				download
				class="{knopf} border border-stone-300 hover:bg-stone-50">PDF</a
			>
			{#if a.status === 'offen'}
				<button
					type="button"
					class="{knopf} border border-stone-300 hover:bg-stone-50"
					onclick={() => ablehnungDialog?.showModal()}>Abgelehnt …</button
				>
				<button
					type="button"
					class="{knopf} bg-teal-700 text-white hover:bg-teal-800"
					onclick={() => annahmeDialog?.showModal()}>Angenommen …</button
				>
			{:else}
				<form method="POST" action={aktion('wiederOeffnen')} use:enhance>
					<button class="{knopf} border border-stone-300 hover:bg-stone-50"
						>Wieder auf „offen“</button
					>
				</form>
			{/if}
			<form method="POST" action={aktion('kopieren')}>
				<button class="{knopf} border border-stone-300 hover:bg-stone-50">Kopieren</button>
			</form>
		{/if}
	{/snippet}
</Kopfzeile>

<main
	class="grid grid-cols-[minmax(0,1fr)] gap-4 p-3 md:gap-6 md:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(17.5rem,21.25rem)]"
>
	<div class="space-y-4">
		{#if form && 'fehler' in form}<Hinweis art="fehler" text={String(form.fehler)} />{/if}
		{#if form && 'abgeschlossen' in form}<Hinweis
				text="Abgeschlossen als Angebot {form.abgeschlossen}."
			/>{/if}
		<section
			class="flex flex-wrap items-start gap-x-6 gap-y-3 rounded-lg bg-white p-4 shadow-sm md:gap-x-10 md:p-5"
		>
			<div>
				<p class="text-xs text-stone-500 uppercase">Status</p>
				<AngebotStatus status={data.status} />
			</div>
			<div class="min-w-0">
				<p class="text-xs text-stone-500 uppercase">Kunde</p>
				{#if data.kunde?.id}<a
						href={resolve(`kunden/${data.kunde.id}`)}
						class="text-teal-700 hover:underline">{data.kunde.name}</a
					>{:else}<span class="text-stone-500">–</span>{/if}
			</div>
			<div>
				<p class="text-xs text-stone-500 uppercase">Angebotsdatum</p>
				<p class="tabular-nums">{formatDatum(a.angebotsdatum)}</p>
			</div>
			<div>
				<p class="text-xs text-stone-500 uppercase">Gültig bis</p>
				<p
					class="tabular-nums {data.status === 'abgelaufen' ? 'font-semibold text-amber-800' : ''}"
				>
					{a.gueltigBis ? formatDatum(a.gueltigBis) : '–'}
				</p>
			</div>
			<div>
				<p class="text-xs text-stone-500 uppercase">Betrag</p>
				<p class="font-semibold tabular-nums">{formatEuro(a.summeBruttoCent)}</p>
			</div>
			{#if a.angenommenAm}<div>
					<p class="text-xs text-stone-500 uppercase">Angenommen am</p>
					<p class="tabular-nums">{formatDatum(a.angenommenAm)}</p>
				</div>{/if}
			{#if a.abgelehntAm}<div>
					<p class="text-xs text-stone-500 uppercase">Abgelehnt am</p>
					<p class="tabular-nums">{formatDatum(a.abgelehntAm)}</p>
				</div>{/if}
			{#if a.status === 'angenommen'}
				<div>
					<p class="text-xs text-stone-500 uppercase">Rechnung</p>
					{#if data.rechnung}
						<a
							href={resolve(`rechnungen/${data.rechnung.id}`)}
							class="text-teal-700 hover:underline"
							>{data.rechnung.nummer ? `Rechnung ${data.rechnung.nummer}` : 'Rechnungsentwurf'}</a
						>
					{:else}
						<form method="POST" action={aktion('rechnungErstellen')}>
							<button class="text-sm text-teal-700 underline">Rechnung erstellen</button>
						</form>
					{/if}
				</div>
			{/if}
			{#if a.notiz}<p class="w-full text-sm text-stone-600">Notiz: {a.notiz}</p>{/if}
		</section>

		{#if entwurf && data.pruefung && !data.pruefung.ok}
			<div class="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
				<p class="font-medium">Vor dem Abschließen noch offen:</p>
				<ul class="mt-1 list-inside list-disc">
					{#each data.pruefung.fehler as f (f)}<li>{f}</li>{/each}
				</ul>
			</div>
		{/if}
		<div class="dokument-rahmen overflow-x-auto"><RechnungsDokument dok={data.dok} /></div>
	</div>
	<aside class="space-y-4 text-sm text-stone-600 xl:max-w-sm">
		<section class="rounded-lg bg-white p-5 shadow-sm">
			<h2 class="text-base font-semibold text-stone-900">So geht es weiter</h2>
			<ol class="mt-2 list-inside list-decimal space-y-1">
				<li>Entwurf bearbeiten und abschließen – dann gibt es die Angebotsnummer.</li>
				<li>PDF herunterladen und an den Kunden schicken.</li>
				<li>
					Zusage: „Angenommen …“ mit Datum – dabei wird die Rechnung erstellt oder eine vorhandene
					verknüpft.
				</li>
			</ol>
		</section>
	</aside>
</main>

<dialog
	bind:this={annahmeDialog}
	class="m-auto w-full max-w-md rounded-xl p-0 shadow-xl backdrop:bg-black/40"
>
	<form
		method="POST"
		action={aktion('annehmen')}
		use:enhance={schliessenBeiErfolg(() => annahmeDialog)}
		class="space-y-4 p-6"
	>
		<h2 class="ueberschrift-abschnitt">Angebot angenommen</h2>
		<label class="block text-sm text-stone-700"
			>Angenommen am<input
				type="date"
				name="datum"
				value={data.heute}
				min={a.angebotsdatum}
				required
				class="mt-1 block w-full rounded-md border-stone-300"
			/></label
		>
		<fieldset class="space-y-2 text-sm">
			<legend class="font-medium text-stone-700">Rechnung</legend>
			<label class="flex items-start gap-2"
				><input type="radio" name="rechnung" value="neu" bind:group={rechnungWahl} class="mt-0.5" />
				<span
					>Rechnungsentwurf aus diesem Angebot erstellen<span class="block text-xs text-stone-500"
						>Kunde und Positionen werden übernommen</span
					></span
				></label
			>
			{#if data.rechnungen.length}
				<label class="flex items-start gap-2"
					><input
						type="radio"
						name="rechnungWahlArt"
						checked={rechnungWahl !== 'neu'}
						onchange={() => (rechnungWahl = String(data.rechnungen[0].id))}
						class="mt-0.5"
					/>
					<span class="flex-1"
						>Mit vorhandener Rechnung verknüpfen
						<select
							class="mt-1 block w-full rounded-md border-stone-300 text-sm"
							disabled={rechnungWahl === 'neu'}
							bind:value={rechnungWahl}
						>
							{#each data.rechnungen as r (r.id)}<option value={String(r.id)}
									>{r.nummer ?? 'Entwurf'} · {formatDatum(r.datum)} · {formatEuro(r.brutto)}</option
								>{/each}
						</select>
						{#if rechnungWahl !== 'neu'}<input
								type="hidden"
								name="rechnung"
								value={rechnungWahl}
							/>{/if}
					</span></label
				>
			{/if}
		</fieldset>
		<div class="flex justify-end gap-3">
			<button type="button" class="text-sm text-stone-600" onclick={() => annahmeDialog?.close()}
				>Abbrechen</button
			>
			<button class="{knopf} bg-teal-700 text-white hover:bg-teal-800">Speichern</button>
		</div>
	</form>
</dialog>

<dialog
	bind:this={ablehnungDialog}
	class="m-auto w-full max-w-md rounded-xl p-0 shadow-xl backdrop:bg-black/40"
>
	<form
		method="POST"
		action={aktion('ablehnen')}
		use:enhance={schliessenBeiErfolg(() => ablehnungDialog)}
		class="space-y-4 p-6"
	>
		<h2 class="ueberschrift-abschnitt">Angebot abgelehnt</h2>
		<label class="block text-sm text-stone-700"
			>Datum<input
				type="date"
				name="datum"
				value={data.heute}
				required
				class="mt-1 block w-full rounded-md border-stone-300"
			/></label
		>
		<label class="block text-sm text-stone-700"
			>Notiz <span class="text-stone-500">(intern, optional)</span><input
				name="notiz"
				placeholder="z. B. Budget fehlt, später nochmal fragen"
				class="mt-1 block w-full rounded-md border-stone-300"
			/></label
		>
		<div class="flex justify-end gap-3">
			<button type="button" class="text-sm text-stone-600" onclick={() => ablehnungDialog?.close()}
				>Abbrechen</button
			>
			<button class="{knopf} bg-stone-800 text-white hover:bg-stone-900">Speichern</button>
		</div>
	</form>
</dialog>
