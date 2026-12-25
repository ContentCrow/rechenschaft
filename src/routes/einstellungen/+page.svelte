<script lang="ts">
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { page } from '$app/state';
	import { formatDatum } from '#lib/domain/datum.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const w = $derived(
		(form && 'werte' in form && form.werte ? form.werte : data.firma) as Record<string, string>
	);
	const fehler = $derived(
		(form && 'fehler' in form && form.fehler ? form.fehler : {}) as Record<string, string>
	);
	const feld = 'mt-1 feld aria-invalid:border-rot';
</script>

<svelte:head><title>Einstellungen · Rechenschaft</title></svelte:head>

{#snippet eingabe(name: string, label: string, klasse = '')}
	<label class="feld-label {klasse}">
		{label}
		<input
			{name}
			value={w[name] ?? ''}
			class={feld}
			aria-invalid={fehler[name] ? 'true' : undefined}
		/>
		{#if fehler[name]}<span class="mt-1 block text-klein text-rot">{fehler[name]}</span>{/if}
	</label>
{/snippet}

{#if page.url.searchParams.has('zurueckgesetzt')}
	<p class="mb-4 max-w-3xl rounded-lg bg-stein p-4 text-sm text-stein-text" role="status">
		✓ Alle Daten wurden zurückgesetzt. Bitte Firmenangaben und Bankverbindung neu eintragen.
	</p>
{/if}
<form
	method="POST"
	action={aktion('firma')}
	use:enhance={() =>
		async ({ update }) =>
			update({ reset: false })}
	class="max-w-3xl space-y-8 blatt p-4 sm:p-6 lg:p-8"
>
	<section class="grid gap-4 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-abschnitt">Firma</h2>
		<div class="space-y-4">
			{@render eingabe('name', 'Firmenname')}
			<div class="grid gap-3 sm:grid-cols-2">
				{@render eingabe('inhaberVorname', 'Vorname Inhaber')}{@render eingabe(
					'inhaberNachname',
					'Nachname Inhaber'
				)}
			</div>
			{@render eingabe('strasse', 'Straße & Hausnummer')}
			<div class="grid gap-3 sm:grid-cols-[8rem_1fr_6rem]">
				{@render eingabe('plz', 'PLZ')}{@render eingabe('ort', 'Ort')}{@render eingabe(
					'land',
					'Land'
				)}
			</div>
		</div>
	</section>
	<section class="grid gap-4 border-t border-linie pt-6 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-abschnitt">Kontakt</h2>
		<div class="grid gap-3 sm:grid-cols-2">
			{@render eingabe('email', 'E-Mail')}{@render eingabe('telefon', 'Telefon')}{@render eingabe(
				'website',
				'Webseite',
				'sm:col-span-2'
			)}
		</div>
	</section>
	<section class="grid gap-4 border-t border-linie pt-6 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-abschnitt">Steuer</h2>
		<div class="space-y-3">
			<div class="grid gap-3 sm:grid-cols-2">
				{@render eingabe('steuernummer', 'Steuernummer')}{@render eingabe(
					'ustIdnr',
					'USt-IdNr. (falls vorhanden)'
				)}
			</div>
			<div class="rounded-md bg-flaeche-2 p-3 text-sm text-stone-700">
				{#each data.steuerstatus as s (s.id)}
					<p>
						{s.art === 'kleinunternehmer'
							? 'Kleinunternehmer (§ 19 UStG)'
							: `Regelbesteuert (${s.versteuerung === 'ist' ? 'Ist' : 'Soll'}-Versteuerung)`} seit {formatDatum(
							s.gueltigAb
						)}{s.gueltigBis ? ` bis ${formatDatum(s.gueltigBis)}` : ''}
					</p>
				{/each}
				<p class="mt-1 text-klein text-leise">
					Ein Wechsel des Steuerstatus wird später hier mit Datum erfasst.
				</p>
			</div>
		</div>
	</section>
	<section class="grid gap-4 border-t border-linie pt-6 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-abschnitt">Bank</h2>
		<div class="grid gap-3 sm:grid-cols-2">
			{@render eingabe('bankName', 'Bank')}{@render eingabe('bic', 'BIC')}{@render eingabe(
				'iban',
				'IBAN',
				'sm:col-span-2'
			)}
		</div>
	</section>
	<div class="border-t border-linie pt-6">
		<div class="flex justify-end">
			<button class="knopf-primaer">Firma und Bank speichern</button>
		</div>
		{#if form?.bereich === 'firma' && 'gespeichert' in form}{#key form}<Hinweis
					text="Gespeichert. Gilt für neue Rechnungen – bereits abgeschlossene bleiben unverändert."
				/>{/key}{/if}
		{#if form?.bereich === 'firma' && 'fehler' in form}<Hinweis
				art="fehler"
				text="Nicht gespeichert – bitte die markierten Felder prüfen."
			/>{/if}
	</div>
</form>

<section class="mt-6 max-w-3xl blatt p-4 sm:p-6 lg:p-8">
	<div class="grid gap-4 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-abschnitt">Logo</h2>
		<div class="space-y-3">
			<div
				class="flex h-28 items-center justify-center rounded-md border border-dashed border-linie-stark bg-flaeche-2 p-3"
			>
				{#if data.logoUrl}<img
						src={data.logoUrl}
						alt="Logo"
						class="max-h-full max-w-full"
					/>{:else}<span class="text-sm text-leise"
						>Kein Logo – auf der Rechnung steht dann der Firmenname.</span
					>{/if}
			</div>
			<form
				method="POST"
				action={aktion('logo')}
				enctype="multipart/form-data"
				use:enhance
				class="flex flex-wrap items-center gap-3"
			>
				<Ablagefeld
					klasse="w-full"
					name="logo"
					accept="image/png,image/jpeg,image/svg+xml,image/webp"
					required
					text="Logo hierher ziehen"
				/>
				<button class="knopf-sekundaer">Logo hochladen</button>
			</form>
			{#if data.logoUrl}
				<form method="POST" action={aktion('logoEntfernen')} use:enhance>
					<button class="knopf-gefahr">Logo entfernen</button>
				</form>
			{/if}
			<p class="text-klein text-leise">
				PNG, JPG, SVG oder WebP, max. 1 MB. Wird mittig über der Rechnung gedruckt (max. 24 mm
				hoch). Bereits abgeschlossene Rechnungen behalten ihr bisheriges Logo.
			</p>
			{#if form?.bereich === 'logo' && 'logoFehler' in form}<Hinweis
					art="fehler"
					text={form.logoFehler}
				/>{/if}
			{#if form?.bereich === 'logo' && 'gespeichert' in form}{#key form}<Hinweis />{/key}{/if}
		</div>
	</div>
</section>

<section class="mt-6 max-w-3xl blatt p-4 sm:p-6 lg:p-8">
	<div class="grid gap-4 lg:grid-cols-[10rem_minmax(0,1fr)]">
		<h2 class="ueberschrift-abschnitt">Unterschrift</h2>
		<div class="space-y-3">
			<div
				class="flex h-28 items-center justify-center rounded-md border border-dashed border-linie-stark bg-flaeche-2 p-3"
			>
				{#if data.unterschriftUrl}<img
						src={data.unterschriftUrl}
						alt="Unterschrift"
						class="max-h-full max-w-full"
					/>{:else}<span class="text-sm text-leise">Keine Unterschrift hinterlegt.</span>{/if}
			</div>
			<form
				method="POST"
				action={aktion('unterschrift')}
				enctype="multipart/form-data"
				use:enhance
				class="flex flex-wrap items-center gap-3"
			>
				<Ablagefeld
					klasse="w-full"
					name="unterschrift"
					accept="image/png,image/jpeg,image/svg+xml,image/webp"
					required
					text="Unterschrift hierher ziehen"
				/>
				<button class="knopf-sekundaer">Unterschrift hochladen</button>
			</form>
			{#if data.unterschriftUrl}
				<form method="POST" action={aktion('unterschriftEntfernen')} use:enhance>
					<button class="knopf-gefahr">Unterschrift entfernen</button>
				</form>
			{/if}
			<p class="text-klein text-leise">
				PNG mit transparentem Hintergrund am besten, max. 1 MB. Erscheint in Angeboten (und anderen
				Dokumenten) dort, wo im Schlusstext <code>{'{unterschrift}'}</code> steht – siehe Einstellungen
				→ Texte. Am einfachsten: auf weißem Papier unterschreiben, abfotografieren, zuschneiden.
			</p>
			{#if form?.bereich === 'unterschrift' && 'unterschriftFehler' in form}<Hinweis
					art="fehler"
					text={form.unterschriftFehler}
				/>{/if}
			{#if form?.bereich === 'unterschrift' && 'gespeichert' in form}{#key form}<Hinweis
					/>{/key}{/if}
		</div>
	</div>
</section>
