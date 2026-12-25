<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Menue from '#lib/components/Menue.svelte';
	import Blaettern from '#lib/components/Blaettern.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import RechnungsDokument from '#lib/components/RechnungsDokument.svelte';
	import { formatBetrag, formatEuro } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import type { PageProps, SubmitFunction } from './$types';

	let { data, form }: PageProps = $props();
	const r = $derived(data.rechnung);
	const entwurf = $derived(r.status === 'entwurf');
	const importiert = $derived(r.quelle === 'import');
	const offenCent = $derived(
		r.typ === 'rechnung' && r.status === 'offen' ? r.summeBruttoCent - data.bezahltCent : 0
	);

	let abschlussDialog: HTMLDialogElement | undefined = $state();
	let zahlungDialog: HTMLDialogElement | undefined = $state();
	let stornoDialog: HTMLDialogElement | undefined = $state();
	let erstattungDialog: HTMLDialogElement | undefined = $state();
	let bestaetigt = $state(false);

	const tageBisFaellig = $derived.by(() => {
		if (!r.faelligAm) return null;
		return Math.round(
			(new Date(r.faelligAm).getTime() - new Date(data.heute).getTime()) / 86_400_000
		);
	});
	const ueberfaellig = $derived(
		r.status === 'offen' && r.typ === 'rechnung' && tageBisFaellig !== null && tageBisFaellig < 0
	);
	const titel = $derived(
		entwurf
			? 'Rechnungsentwurf'
			: `${r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung'} ${r.nummer}`
	);
	const zeit = (d: Date) =>
		new Date(d).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
	const fehlerVon = (bereich: string) =>
		form && 'bereich' in form && form.bereich === bereich && 'fehler' in form
			? (form.fehler as string)
			: null;
	/** Läuft gerade ein Dialogformular? Dann nimmt es keinen zweiten Klick an. */
	let sendet = $state(false);
	const schliessenBeiErfolg =
		(d: () => HTMLDialogElement | undefined): SubmitFunction =>
		({ cancel }) => {
			if (sendet) return cancel();
			sendet = true;
			return async ({ update, result }) => {
				try {
					await update({ reset: false });
					if (result.type === 'success' || result.type === 'redirect') d()?.close();
				} finally {
					sendet = false;
				}
			};
		};
</script>

<svelte:head><title>{titel} · Rechenschaft</title></svelte:head>

<Kopfzeile {titel} zurueck={resolve(`rechnungen${data.blaettern.query}`)}>
	{#snippet aktionen()}
		<Blaettern n={data.blaettern} />
		{#if entwurf}
			<a
				href={resolve(`rechnungen/${r.id}/pdf?anzeigen=1`)}
				data-sveltekit-reload
				target="_blank"
				rel="noopener"
				class="knopf-sekundaer">Vorschau-PDF</a
			>
			<a href={resolve(`rechnungen/${r.id}/bearbeiten`)} class="knopf-sekundaer">Bearbeiten</a>
			<button
				type="button"
				class="knopf-primaer"
				onclick={() => {
					bestaetigt = false;
					abschlussDialog?.showModal();
				}}>Abschließen …</button
			>
			<Menue beschriftung="Weitere Aktionen">
				{#snippet knopf()}Mehr{/snippet}
				<form
					method="POST"
					action={aktion('loeschen')}
					use:enhance={mitBestaetigung('Entwurf endgültig löschen?')}
				>
					<button class="menue-eintrag text-rot">Entwurf löschen</button>
				</form>
			</Menue>
		{:else}
			{#if !importiert || data.originalPdf}
				<a
					href={resolve(`rechnungen/${r.id}/pdf?anzeigen=1`)}
					data-sveltekit-reload
					target="_blank"
					rel="noopener"
					class="knopf-sekundaer">Drucken / Ansehen</a
				>
				<a href={resolve(`rechnungen/${r.id}/pdf`)} download class="knopf-sekundaer"
					>PDF herunterladen</a
				>
			{/if}
			{#if data.eRechnung.xml || (data.eRechnung.gewaehlt && data.eRechnung.ausstellbar && !importiert)}
				<a
					href={resolve(`rechnungen/${r.id}/xml`)}
					download
					class="knopf-sekundaer"
					title="E-Rechnung im Format XRechnung 3.0 (UN/CEFACT CII)">XRechnung (XML)</a
				>
			{/if}
			{#if r.typ === 'rechnung' && r.status === 'offen'}
				<button type="button" class="knopf-primaer" onclick={() => zahlungDialog?.showModal()}
					>Zahlung erfassen</button
				>
			{/if}
			{#if r.typ === 'rechnung' && data.erstattungOffenCent}
				<button
					type="button"
					class={r.status === 'offen' ? 'knopf-sekundaer' : 'knopf-primaer'}
					onclick={() => erstattungDialog?.showModal()}>Erstattung erfassen</button
				>
			{/if}
			<Menue beschriftung="Weitere Aktionen">
				{#snippet knopf()}Mehr{/snippet}
				<form method="POST" action={aktion('kopieren')}>
					<button class="menue-eintrag">Kopieren und bearbeiten</button>
				</form>
				{#if r.typ === 'rechnung' && (r.status === 'offen' || r.status === 'bezahlt')}
					<button
						type="button"
						class="menue-eintrag text-rot"
						onclick={() => stornoDialog?.showModal()}>Stornieren …</button
					>
				{/if}
				{#if data.zuruecknehmenGrund === null}
					<form
						method="POST"
						action={aktion('zuruecknehmen')}
						use:enhance={mitBestaetigung(
							`Abschluss zurücknehmen? Die Rechnung wird wieder ein Entwurf und die Nummer ${r.nummer} wird frei.`
						)}
					>
						<button class="menue-eintrag">Abschluss zurücknehmen</button>
					</form>
				{:else if r.typ === 'rechnung' && r.status === 'offen'}
					<p class="px-4 py-2 text-klein text-leise" title={data.zuruecknehmenGrund}>
						Zurücknehmen nicht möglich: {data.zuruecknehmenGrund}
					</p>
				{/if}
			</Menue>
		{/if}
	{/snippet}
</Kopfzeile>

<main class="mit-rand">
	<div class="min-w-0 space-y-4 p-3 md:px-6 md:py-4">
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
				<StatusBadge status={r.status} {ueberfaellig} typ={r.typ} />
				{#if r.eRechnung && (data.eRechnung.xml || data.eRechnung.ausstellbar)}<span
						class="mt-1 block w-fit rounded-full bg-teal-50 px-2 py-0.5 text-klein text-teal-800"
						>E-Rechnung</span
					>{/if}
			</div>
			<div class="min-w-0">
				<p class="text-klein text-leise">Kunde</p>
				{#if data.kunde}
					{#if data.kunde.id}<a
							href={resolve(`kunden/${data.kunde.id}`)}
							class="font-medium text-teal-800 hover:underline">{data.kunde.name}</a
						>{:else}<p class="font-medium">{data.kunde.name}</p>{/if}
					{#if data.kunde.zusatz}<p class="text-sm text-leise">{data.kunde.zusatz}</p>{/if}
					<p class="mt-1 space-x-3 text-sm text-leise">
						{#if data.kunde.email}<a href="mailto:{data.kunde.email}" class="hover:underline"
								>{data.kunde.email}</a
							>{/if}
						{#if data.kunde.telefon}<a
								href="tel:{data.kunde.telefon.replace(/[^\d+]/g, '')}"
								class="hover:underline">{data.kunde.telefon}</a
							>{/if}
					</p>
				{:else}<p class="text-leise">–</p>{/if}
			</div>
			<div>
				<p class="text-klein text-leise">Rechnungsdatum</p>
				<p class="tabular-nums">{formatDatum(r.rechnungsdatum)}</p>
			</div>
			<!-- Ab xl stehen Betrag und Fälligkeit in der Randspalte -->
			<div class="xl:hidden">
				<p class="text-klein text-leise">{r.status === 'offen' ? 'Noch offen' : 'Betrag'}</p>
				<p class="font-semibold tabular-nums">
					{formatEuro(r.status === 'offen' ? offenCent : r.summeBruttoCent)}
				</p>
			</div>
			{#if r.typ === 'rechnung' && r.status === 'offen' && r.faelligAm}<div class="xl:hidden">
					<p class="text-klein text-leise">Fällig</p>
					<p class="tabular-nums {ueberfaellig ? 'text-rot' : ''}">{formatDatum(r.faelligAm)}</p>
				</div>{/if}
			{#if data.stornoZu}<div>
					<p class="text-klein text-leise">Storno zu</p>
					<a class="text-teal-700 underline" href={resolve(`rechnungen/${data.stornoZu.id}`)}
						>Rechnung {data.stornoZu.nummer}</a
					>
				</div>{/if}
			{#if data.storno}<div>
					<p class="text-klein text-leise">Storniert durch</p>
					<a class="text-teal-700 underline" href={resolve(`rechnungen/${data.storno.id}`)}
						>Stornorechnung {data.storno.nummer}</a
					>
				</div>{/if}
		</section>

		{#if form && 'abgeschlossen' in form}<p class="rounded bg-stein p-3 text-sm text-stein-text">
				✓ Rechnung {form.abgeschlossen} abgeschlossen. Sie kann jetzt nicht mehr geändert werden.
			</p>{/if}
		{#if form && 'zahlungErfasst' in form}<p
				role="status"
				class="rounded bg-stein p-3 text-sm text-stein-text"
			>
				✓ {form.zahlungErfasst}
			</p>{/if}
		{#if form && 'loeschFehler' in form}<Hinweis
				art="fehler"
				text={form.loeschFehler as string}
			/>{/if}
		{#if fehlerVon('zuruecknehmen')}<Hinweis art="fehler" text={fehlerVon('zuruecknehmen')!} />{/if}
		{#if data.angebote.length}<p class="rounded bg-teal-50 p-3 text-sm text-teal-900">
				Zu {data.angebote.length === 1 ? 'Angebot' : 'Angeboten'}
				{#each data.angebote as an, i (an.id)}{i ? ', ' : ''}<a
						href={resolve(`angebote/${an.id}`)}
						class="underline">{an.nummer ?? 'Entwurf'}</a
					>{/each}
			</p>{/if}
		{#if data.erstattungOffenCent}<p class="rounded bg-klaeren-hell p-3 text-sm text-klaeren">
				Zu dieser stornierten Rechnung sind {formatEuro(data.erstattungOffenCent)} eingegangen und noch
				nicht als erstattet erfasst. Bis dahin zählen sie als Einnahme.
				{#if data.stornoZu}<a href={resolve(`rechnungen/${data.stornoZu.id}`)} class="underline"
						>Zur Rechnung {data.stornoZu.nummer}</a
					>{/if}
			</p>{/if}
		{#if r.stornogrund}<p class="rounded bg-flaeche-2 p-3 text-sm text-stone-700">
				<span class="font-medium">Stornogrund (intern):</span>
				{r.stornogrund}
			</p>{/if}
		{#if entwurf && data.pruefung && !data.pruefung.ok}
			<div class="rounded-lg border border-klaeren bg-klaeren-hell p-4 text-sm text-klaeren">
				<p class="font-medium">Vor dem Abschließen noch offen:</p>
				<ul class="mt-1 list-inside list-disc">
					{#each data.pruefung.fehler as f (f)}<li>{f}</li>{/each}
				</ul>
			</div>
		{/if}

		{#if data.dok}
			<div class="dokument-rahmen overflow-x-auto"><RechnungsDokument dok={data.dok} /></div>
		{:else if data.originalPdf}
			<p class="text-sm text-leise">Original-PDF aus invoiz (archiviert, unverändert):</p>
			<iframe
				src="/rechnungen/{r.id}/pdf?anzeigen=1"
				title="Original-PDF"
				class="h-[80vh] w-full blatt"
			></iframe>
		{:else}
			<p class="blatt p-6 text-sm text-leise">
				Aus invoiz importiert – zu dieser Rechnung wurde kein Original-PDF hochgeladen. Du kannst es
				im Bereich „Import“ der Einstellungen nachreichen.
			</p>
		{/if}
	</div>

	<aside class="min-w-0 xl:sticky xl:top-16">
		<section class="rand-karte space-y-3 text-sm tabular-nums xl:static">
			<h2 class="ueberschrift-teil">Rechnungsbetrag</h2>
			<dl class="space-y-1.5">
				<div class="flex items-baseline justify-between gap-2">
					<dt>Gesamt</dt>
					<dd class="font-semibold">{formatEuro(r.summeBruttoCent)}</dd>
				</div>
				{#if r.typ === 'rechnung' && (r.status === 'offen' || r.status === 'bezahlt')}
					{#if data.bezahltCent}<div class="flex justify-between gap-2">
							<dt>Bezahlt</dt>
							<dd>{formatEuro(data.bezahltCent)}</dd>
						</div>{/if}
					<div
						class="flex items-baseline justify-between gap-2 border-t border-linie-stark pt-2 font-semibold"
					>
						<dt>Noch offen</dt>
						<dd class="endsumme text-xl">{formatEuro(offenCent)}</dd>
					</div>
				{:else if data.erstattungOffenCent}
					<div class="flex justify-between gap-2 font-semibold text-klaeren">
						<dt>Zu erstatten</dt>
						<dd>{formatEuro(data.erstattungOffenCent)}</dd>
					</div>
				{/if}
				{#if r.typ === 'rechnung' && r.faelligAm && r.status !== 'storniert'}
					<div
						class="flex items-baseline justify-between gap-2 pt-2 {ueberfaellig
							? 'text-rot'
							: 'text-leise'}"
					>
						<dt>Fällig</dt>
						<dd class="text-right">
							{formatDatum(r.faelligAm)}
							{#if r.status === 'offen' && tageBisFaellig !== null}
								<span class="block text-klein"
									>{ueberfaellig
										? 'seit ' + -tageBisFaellig + (tageBisFaellig === -1 ? ' Tag' : ' Tagen')
										: tageBisFaellig === 0
											? 'heute'
											: 'in ' + tageBisFaellig + (tageBisFaellig === 1 ? ' Tag' : ' Tagen')}</span
								>
							{/if}
						</dd>
					</div>{/if}
			</dl>
		</section>
		<div class="space-y-4 p-3 md:px-6 xl:px-0 xl:pt-4">
			{#if r.typ === 'rechnung' && !entwurf}
				<section class="blatt p-5">
					<h2 class="ueberschrift-teil">Zahlungen</h2>
					{#if fehlerVon('zahlungLoeschen')}<Hinweis
							art="fehler"
							text={fehlerVon('zahlungLoeschen')!}
						/>{/if}
					<ul class="mt-3 space-y-2 text-sm">
						{#each data.zahlungen as z (z.id)}
							<li class="flex items-start justify-between gap-2">
								<div>
									<p class="tabular-nums">
										{formatDatum(z.datum)} ·
										<span class="font-medium">{formatEuro(z.betragCent)}</span>
										{#if r.status === 'storniert' && z.betragCent < 0}(Erstattung){/if}
									</p>
									{#if z.notiz}<p class="text-klein text-leise">{z.notiz}</p>{/if}
								</div>
								{#if r.status !== 'storniert' || z.betragCent < 0}
									<form
										method="POST"
										action={aktion('zahlungLoeschen')}
										use:enhance={mitBestaetigung(
											r.status === 'storniert' ? 'Erstattung löschen?' : 'Zahlung löschen?'
										)}
									>
										<input type="hidden" name="zahlungId" value={z.id} /><button
											class="text-klein text-rot hover:underline">Löschen</button
										>
									</form>
								{/if}
							</li>
						{:else}
							<li class="text-leise">Noch keine Zahlung erfasst.</li>
						{/each}
					</ul>
				</section>
			{/if}
			<section class="blatt p-5">
				<h2 class="ueberschrift-teil">Verlauf</h2>
				<ol class="mt-3 space-y-3 text-sm">
					{#each data.aktivitaeten as a (a.id)}
						<li>
							<p>{a.text}</p>
							<p class="text-klein text-leise">{zeit(a.erstelltAm)}</p>
						</li>
					{:else}
						<li class="text-leise">Noch keine Einträge.</li>
					{/each}
				</ol>
			</section>
		</div>
	</aside>
</main>

<!-- Abschließen -->
<dialog bind:this={abschlussDialog} class="m-auto w-full max-w-lg fenster">
	<form
		method="POST"
		action={aktion('abschliessen')}
		use:enhance={schliessenBeiErfolg(() => abschlussDialog)}
		class="space-y-4"
	>
		<input type="hidden" name="vorgang" value={data.vorgang ?? ''} />
		<h2 class="ueberschrift-abschnitt">Rechnung abschließen?</h2>
		<p class="text-sm text-stone-700">
			Die Rechnung erhält ihre endgültige Nummer und wird <b>unveränderlich</b>{data.eRechnung
				.gewaehlt
				? ', das XML der E-Rechnung wird mit festgeschrieben'
				: ''}. Solange du sie nicht geöffnet oder verschickt hast, kannst du den Abschluss
			zurücknehmen; danach sind Korrekturen nur per Stornorechnung möglich.
		</p>
		{#if data.pruefung?.warnungen.length}
			<ul class="list-inside list-disc rounded bg-klaeren-hell p-3 text-sm text-klaeren">
				{#each data.pruefung.warnungen as w (w)}<li>{w}</li>{/each}
			</ul>
		{/if}
		{#if data.pruefung && !data.pruefung.ok}
			<ul class="list-inside list-disc rounded bg-rot-hell p-3 text-sm text-rot">
				{#each data.pruefung.fehler as f (f)}<li>{f}</li>{/each}
			</ul>
		{:else}
			<label class="flex items-start gap-2 text-sm"
				><input
					type="checkbox"
					bind:checked={bestaetigt}
					class="mt-0.5 rounded border-linie-stark"
				/>Ich habe die Vorschau geprüft.</label
			>
		{/if}
		{#if form && 'abschlussFehler' in form}{#each form.abschlussFehler as f (f)}<Hinweis
					art="fehler"
					text={f}
				/>{/each}{/if}
		<div class="flex flex-wrap justify-end gap-2">
			<button type="button" class="knopf-sekundaer" onclick={() => abschlussDialog?.close()}
				>Abbrechen</button
			>
			<button
				disabled={sendet || !bestaetigt || (data.pruefung !== null && !data.pruefung.ok)}
				class="knopf-primaer">{sendet ? 'Wird abgeschlossen …' : 'Endgültig abschließen'}</button
			>
		</div>
	</form>
</dialog>

<!-- Zahlung erfassen -->
<dialog bind:this={zahlungDialog} class="m-auto w-full max-w-md fenster">
	{#key data.zahlungen.length}
		<form
			method="POST"
			action={aktion('zahlung')}
			use:enhance={schliessenBeiErfolg(() => zahlungDialog)}
			class="space-y-4"
		>
			<input type="hidden" name="vorgang" value={data.zahlungVorgang} />
			<h2 class="ueberschrift-abschnitt">Zahlung erfassen</h2>
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="feld-label"
					>Zahlungsdatum<input
						type="date"
						name="datum"
						value={data.heute}
						required
						class="mt-1 feld"
					/></label
				>
				<label class="feld-label"
					>Betrag (€)<input
						name="betrag"
						value={formatBetrag(offenCent)}
						inputmode="decimal"
						required
						class="mt-1 feld text-right"
					/></label
				>
			</div>
			<label class="feld-label"
				>Notiz (optional)<input
					name="notiz"
					placeholder="z. B. Überweisung N26"
					class="mt-1 feld"
				/></label
			>
			<p class="text-klein text-leise">
				Das Zahlungsdatum zählt für die Einnahmen-Überschuss-Rechnung. Bei vollständiger Zahlung
				wird die Rechnung als „bezahlt“ markiert.
			</p>
			{#if fehlerVon('zahlung')}<Hinweis art="fehler" text={fehlerVon('zahlung')!} />{/if}
			{#if fehlerVon('zahlung') && form && 'bestaetigen' in form && form.bestaetigen}
				<label class="flex items-start gap-2 text-sm"
					><input type="checkbox" name="bestaetigt" class="mt-0.5 rounded border-linie-stark" />Das
					stimmt, trotzdem erfassen.</label
				>
			{/if}
			<div class="flex flex-wrap justify-end gap-2">
				<button type="button" class="knopf-sekundaer" onclick={() => zahlungDialog?.close()}
					>Abbrechen</button
				>
				<button disabled={sendet} class="knopf-primaer"
					>{sendet ? 'Wird gespeichert …' : 'Zahlung speichern'}</button
				>
			</div>
		</form>
	{/key}
</dialog>

<!-- Erstattung nach Storno -->
<dialog bind:this={erstattungDialog} class="m-auto w-full max-w-md fenster">
	{#key data.zahlungen.length}
		<form
			method="POST"
			action={aktion('erstattung')}
			use:enhance={schliessenBeiErfolg(() => erstattungDialog)}
			class="space-y-4"
		>
			<input type="hidden" name="vorgang" value={data.zahlungVorgang} />
			<h2 class="ueberschrift-abschnitt">Erstattung erfassen</h2>
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="feld-label"
					>Datum der Erstattung<input
						type="date"
						name="datum"
						value={data.heute}
						required
						class="mt-1 feld"
					/></label
				>
				<label class="feld-label"
					>Betrag (€)<input
						name="betrag"
						value={formatBetrag(data.erstattungOffenCent)}
						inputmode="decimal"
						required
						class="mt-1 feld text-right"
					/></label
				>
			</div>
			<label class="feld-label">Notiz (optional)<input name="notiz" class="mt-1 feld" /></label>
			<p class="text-klein text-leise">
				Die Erstattung mindert die Einnahmen in dem Jahr, in dem du das Geld zurückgezahlt hast.
			</p>
			{#if fehlerVon('erstattung')}<Hinweis art="fehler" text={fehlerVon('erstattung')!} />{/if}
			<div class="flex flex-wrap justify-end gap-2">
				<button type="button" class="knopf-sekundaer" onclick={() => erstattungDialog?.close()}
					>Abbrechen</button
				>
				<button disabled={sendet} class="knopf-primaer"
					>{sendet ? 'Wird gespeichert …' : 'Erstattung speichern'}</button
				>
			</div>
		</form>
	{/key}
</dialog>

<!-- Stornieren -->
<dialog bind:this={stornoDialog} class="m-auto w-full max-w-lg fenster">
	<form
		method="POST"
		action={aktion('stornieren')}
		use:enhance={schliessenBeiErfolg(() => stornoDialog)}
		class="space-y-4"
	>
		<h2 class="ueberschrift-abschnitt">Rechnung {r.nummer} stornieren</h2>
		<p class="text-sm text-stone-700">
			Es wird die Stornorechnung <b>{r.nummer}-S</b> mit heutigem Datum und negativen Beträgen
			erstellt. Die Rechnung {r.nummer} wird als storniert markiert. Das lässt sich nicht rückgängig machen.
		</p>
		<label class="feld-label"
			>Stornogrund (optional, nur intern)<textarea name="grund" rows="2" class="mt-1 feld"
			></textarea></label
		>
		<label class="flex items-start gap-2 text-sm"
			><input type="checkbox" name="korrektur" class="mt-0.5 rounded border-linie-stark" />Danach
			korrigierte Rechnung als Entwurf anlegen (Kopie von {r.nummer})</label
		>
		{#if fehlerVon('storno')}<Hinweis art="fehler" text={fehlerVon('storno')!} />{/if}
		<div class="flex flex-wrap justify-end gap-2">
			<button type="button" class="knopf-sekundaer" onclick={() => stornoDialog?.close()}
				>Abbrechen</button
			>
			<button disabled={sendet} class="knopf bg-gefahr"
				>{sendet ? 'Wird storniert …' : 'Stornieren'}</button
			>
		</div>
	</form>
</dialog>
