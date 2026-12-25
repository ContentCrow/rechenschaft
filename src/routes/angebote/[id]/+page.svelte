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
				<button class="knopf-gefahr">Entwurf löschen</button>
			</form>
			<a
				href={resolve(`angebote/${a.id}/pdf?anzeigen=1`)}
				data-sveltekit-reload
				target="_blank"
				rel="noopener"
				class="knopf-sekundaer">Vorschau-PDF</a
			>
			<a href={resolve(`angebote/${a.id}/bearbeiten`)} class="knopf-sekundaer">Bearbeiten</a>
			<form method="POST" action={aktion('abschliessen')} use:enhance>
				<button
					class="knopf-primaer"
					disabled={!data.pruefung?.ok}
					title={data.pruefung?.ok ? 'Nummer vergeben und einfrieren' : 'Erst die Hinweise beheben'}
					>Angebot abschließen</button
				>
			</form>
		{:else}
			<a
				href={resolve(`angebote/${a.id}/pdf?anzeigen=1`)}
				data-sveltekit-reload
				target="_blank"
				rel="noopener"
				class="knopf-sekundaer">PDF ansehen</a
			>
			<a href={resolve(`angebote/${a.id}/pdf`)} download class="knopf-sekundaer"
				>PDF herunterladen</a
			>
			{#if a.status === 'offen'}
				<button type="button" class="knopf-sekundaer" onclick={() => ablehnungDialog?.showModal()}
					>Ablehnung erfassen</button
				>
				<button type="button" class="knopf-primaer" onclick={() => annahmeDialog?.showModal()}
					>Annahme erfassen</button
				>
			{:else}
				<form method="POST" action={aktion('wiederOeffnen')} use:enhance>
					<button class="knopf-sekundaer">Wieder auf „offen“</button>
				</form>
			{/if}
			<form method="POST" action={aktion('kopieren')}>
				<button class={a.status === 'abgelehnt' ? 'knopf-primaer' : 'knopf-sekundaer'}
					>Angebot kopieren</button
				>
			</form>
		{/if}
	{/snippet}
</Kopfzeile>

<main class="mit-rand">
	<div class="min-w-0 space-y-4 p-3 md:px-6 md:py-4">
		{#if form && 'fehler' in form}<Hinweis art="fehler" text={String(form.fehler)} />{/if}
		{#if form && 'abgeschlossen' in form}<Hinweis
				text="Abgeschlossen als Angebot {form.abgeschlossen}."
			/>{/if}
		<section
			class="flex flex-wrap items-start gap-x-6 gap-y-3 blatt p-4 text-sm wrap-anywhere {entwurf
				? 'border-dashed'
				: ''}"
		>
			<div>
				<p class="mb-1 flex items-center gap-1 text-klein text-leise">
					{#if !entwurf}<svg
							class="size-3.5"
							viewBox="0 0 16 16"
							stroke="currentColor"
							fill="none"
							aria-hidden="true"
							><rect x="2.5" y="7" width="11" height="8" rx="1.5" /><path
								d="M5 7V4a3 3 0 0 1 6 0v3"
							/></svg
						>{/if}Status
				</p>
				<AngebotStatus status={data.status} />
			</div>
			<div class="min-w-0">
				<p class="text-klein text-leise">Kunde</p>
				{#if data.kunde?.id}<a
						href={resolve(`kunden/${data.kunde.id}`)}
						class="text-teal-800 hover:underline">{data.kunde.name}</a
					>{:else}<span class="text-leise">–</span>{/if}
			</div>
			<div>
				<p class="text-klein text-leise">Angebotsdatum</p>
				<p class="tabular-nums">{formatDatum(a.angebotsdatum)}</p>
			</div>
			<div>
				<p class="text-klein text-leise">Gültig bis</p>
				<p class="tabular-nums {data.status === 'abgelaufen' ? 'font-semibold text-klaeren' : ''}">
					{a.gueltigBis ? formatDatum(a.gueltigBis) : '–'}
				</p>
			</div>
			<div>
				<p class="text-klein text-leise">Betrag</p>
				<p class="font-semibold tabular-nums">{formatEuro(a.summeBruttoCent)}</p>
			</div>
			{#if a.angenommenAm}<div>
					<p class="text-klein text-leise">Angenommen am</p>
					<p class="tabular-nums">{formatDatum(a.angenommenAm)}</p>
				</div>{/if}
			{#if a.abgelehntAm}<div>
					<p class="text-klein text-leise">Abgelehnt am</p>
					<p class="tabular-nums">{formatDatum(a.abgelehntAm)}</p>
				</div>{/if}
			{#if a.status === 'angenommen'}
				<div>
					<p class="text-klein text-leise">Rechnung</p>
					{#if data.rechnung}
						<a href={resolve(`rechnungen/${data.rechnung.id}`)} class="knopf-primaer"
							>{data.rechnung.nummer ? `Rechnung ${data.rechnung.nummer}` : 'Rechnungsentwurf'}</a
						>
					{:else}
						<form method="POST" action={aktion('rechnungErstellen')}>
							<button class="knopf-primaer">Rechnung erstellen</button>
						</form>
					{/if}
				</div>
			{/if}
			{#if a.notiz}<p class="w-full text-sm text-leise">Notiz: {a.notiz}</p>{/if}
		</section>

		{#if entwurf && data.pruefung && !data.pruefung.ok}
			<div class="rounded-lg border border-klaeren bg-klaeren-hell p-4 text-sm text-klaeren">
				<p class="font-medium">Vor dem Abschließen noch offen:</p>
				<ul class="mt-1 list-inside list-disc">
					{#each data.pruefung.fehler as f (f)}<li>{f}</li>{/each}
				</ul>
			</div>
		{/if}
		<div class="dokument-rahmen overflow-x-auto"><RechnungsDokument dok={data.dok} /></div>
	</div>
	<aside class="rand-karte text-sm text-leise">
		<section>
			<h2 class="text-base font-semibold text-stone-900">So geht es weiter</h2>
			<ol class="mt-2 list-inside list-decimal space-y-1">
				<li>Entwurf bearbeiten und abschließen – dann gibt es die Angebotsnummer.</li>
				<li>PDF herunterladen und an den Kunden schicken.</li>
				<li>
					Zusage: „Annahme erfassen“ mit Datum – dabei wird die Rechnung erstellt oder eine
					vorhandene verknüpft.
				</li>
			</ol>
		</section>
	</aside>
</main>

<dialog bind:this={annahmeDialog} class="m-auto w-full max-w-md fenster">
	<form
		method="POST"
		action={aktion('annehmen')}
		use:enhance={schliessenBeiErfolg(() => annahmeDialog)}
		class="space-y-4"
	>
		<h2 class="ueberschrift-abschnitt">Angebot angenommen</h2>
		<label class="feld-label"
			>Angenommen am<input
				type="date"
				name="datum"
				value={data.heute}
				min={a.angebotsdatum}
				required
				class="mt-1 feld"
			/></label
		>
		<fieldset class="space-y-2 text-sm">
			<legend class="font-medium text-stone-700">Rechnung</legend>
			<label class="flex items-start gap-2"
				><input
					type="radio"
					name="rechnung"
					value="neu"
					bind:group={rechnungWahl}
					class="mt-0.5 border-linie-stark"
				/>
				<span
					>Rechnungsentwurf aus diesem Angebot erstellen<span class="block text-klein text-leise"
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
						class="mt-0.5 border-linie-stark"
					/>
					<span class="flex-1"
						>Mit vorhandener Rechnung verknüpfen
						<select class="mt-1 feld" disabled={rechnungWahl === 'neu'} bind:value={rechnungWahl}>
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
		<div class="flex flex-wrap justify-end gap-3">
			<button type="button" class="knopf-sekundaer" onclick={() => annahmeDialog?.close()}
				>Abbrechen</button
			>
			<button class="knopf-primaer">Annahme speichern</button>
		</div>
	</form>
</dialog>

<dialog bind:this={ablehnungDialog} class="m-auto w-full max-w-md fenster">
	<form
		method="POST"
		action={aktion('ablehnen')}
		use:enhance={schliessenBeiErfolg(() => ablehnungDialog)}
		class="space-y-4"
	>
		<h2 class="ueberschrift-abschnitt">Angebot abgelehnt</h2>
		<label class="feld-label"
			>Datum<input type="date" name="datum" value={data.heute} required class="mt-1 feld" /></label
		>
		<label class="feld-label"
			>Notiz <span class="text-leise">(intern, optional)</span><input
				name="notiz"
				placeholder="z. B. Budget fehlt, später nochmal fragen"
				class="mt-1 feld"
			/></label
		>
		<div class="flex flex-wrap justify-end gap-3">
			<button type="button" class="knopf-sekundaer" onclick={() => ablehnungDialog?.close()}
				>Abbrechen</button
			>
			<button class="knopf-primaer">Ablehnung speichern</button>
		</div>
	</form>
</dialog>
