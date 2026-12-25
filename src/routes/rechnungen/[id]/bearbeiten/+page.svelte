<!--
  Rechnungseditor im Seitenlayout: Aufbau wie das spätere Dokument, Felder direkt an ihrer Stelle.
  Die exakte Darstellung (identisch mit dem PDF) zeigt die Ansicht nach dem Speichern.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { beforeNavigate, goto } from '$app/navigation';
	import { frage } from '#lib/bestaetigung.svelte.js';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import Auswahlfeld from '#lib/components/Auswahlfeld.svelte';
	import TextVorschau from '#lib/components/TextVorschau.svelte';
	import { kundenName } from '#lib/domain/kunde.js';
	import { formatBetrag, formatEuro, rechnungsSummen } from '#lib/domain/geld.js';
	import { anschrift, parsePositionen, type PositionEingabe } from '#lib/domain/rechnung.js';
	import { faelligkeit, STANDARDTEXTE } from '#lib/domain/zahlungsbedingung.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// ---- Zustand (Startwerte aus dem Server; die Seite wird nach dem Speichern nicht neu aufgebaut)
	// svelte-ignore state_referenced_locally
	const r = data.rechnung;
	let kundeId = $state<number | null>(r.kundeId);
	let kundeSuche = $state('');
	let rechnungsdatum = $state(r.rechnungsdatum);
	let leistungVon = $state(r.leistungVon ?? '');
	let leistungBis = $state(r.leistungBis ?? '');
	let zeitraum = $state(Boolean(r.leistungBis));
	let zahlungsbedingungId = $state<number | null>(r.zahlungsbedingungId);
	let titel = $state(r.titel);
	let einleitung = $state(r.einleitung);
	let schlusstext = $state(r.schlusstext);
	// svelte-ignore state_referenced_locally
	let positionen = $state<PositionEingabe[]>(
		data.positionen.length ? data.positionen : [leerePosition()]
	);
	let geaendert = $state(false);

	const kunde = $derived(data.kunden.find((k) => k.id === kundeId) ?? null);
	/** Vereinbarungen, bei denen der gewählte Kunde Leistungs- oder Rechnungsempfänger ist. */
	const absprachen = $derived(
		kundeId
			? data.vereinbarungen.filter(
					(v) => v.kundeId === kundeId || v.rechnungsempfaengerId === kundeId
				)
			: []
	);
	const bedingung = $derived(data.zahlungsbedingungen.find((b) => b.id === zahlungsbedingungId));
	const auswertung = $derived(parsePositionen(positionen, data.kleinunternehmer));
	const summen = $derived(rechnungsSummen(auswertung.positionen, data.kleinunternehmer));
	const kundenOptionen = $derived(
		data.kunden.map((k) => ({
			id: k.id,
			label: kundenName(k),
			zusatz: `${k.nummer} · ${k.plz} ${k.ort}`
		}))
	);
	const artikelOptionen = $derived(
		data.artikel.map((a) => ({
			id: a.id,
			label: a.bezeichnung,
			zusatz: `${a.nummer} · ${formatEuro(a.preisNettoCent)} / ${a.einheitName}`
		}))
	);
	const einheitStandard = $derived(data.einheiten[0]);

	function leerePosition(): PositionEingabe {
		const e = data.einheiten[0];
		return {
			artikelId: null,
			artikelnummer: '',
			bezeichnung: '',
			beschreibung: '',
			menge: '1',
			einheitName: e?.name ?? '',
			einheitCode: e?.codeUnece ?? 'H87',
			preis: '',
			rabatt: ''
		};
	}
	function aendern() {
		geaendert = true;
	}
	function waehleKunde(id: number) {
		kundeId = id;
		kundeSuche = '';
		const k = data.kunden.find((x) => x.id === id);
		if (k?.zahlungsbedingungId) zahlungsbedingungId = k.zahlungsbedingungId;
		aendern();
	}
	function uebernimmArtikel(i: number, artikelId: number) {
		const a = data.artikel.find((x) => x.id === artikelId);
		if (!a) return;
		const rabatt = kunde?.rabattHundertstel
			? String(kunde.rabattHundertstel / 100).replace('.', ',')
			: '';
		positionen[i] = {
			...positionen[i],
			artikelId: a.id,
			artikelnummer: a.nummer,
			bezeichnung: a.bezeichnung,
			beschreibung: a.beschreibung,
			einheitName: a.einheitName,
			einheitCode: a.einheitCode,
			preis: formatBetrag(a.preisNettoCent),
			rabatt
		};
		aendern();
	}
	function verschiebe(i: number, um: number) {
		const j = i + um;
		if (j < 0 || j >= positionen.length) return;
		[positionen[i], positionen[j]] = [positionen[j], positionen[i]];
		aendern();
	}
	function zeilenGesamt(i: number) {
		const einzeln = parsePositionen([positionen[i]], data.kleinunternehmer);
		return einzeln.positionen[0] ? formatEuro(einzeln.positionen[0].gesamtNettoCent) : '–';
	}

	// Ungespeicherte Änderungen: eigener Dialog (beim Schließen des Tabs fragt der Browser selbst)
	let verlassenBestaetigt = false;
	beforeNavigate((nav) => {
		if (!geaendert || verlassenBestaetigt || nav.type === 'form' || nav.type === 'leave') return;
		nav.cancel();
		const ziel = nav.to?.url;
		frage('Es gibt ungespeicherte Änderungen. Seite trotzdem verlassen?', {
			knopf: 'Verlassen',
			gefahr: true
		}).then((ok) => {
			if (ok && ziel) {
				verlassenBestaetigt = true;
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- Ziel der abgebrochenen Navigation, schon aufgelöst
				goto(ziel);
			}
		});
	});

	const feld = 'feld min-w-0 bg-flaeche-2 px-2 focus:bg-flaeche focus:ring-teal-700';
	const zahlFeld = feld + ' text-right tabular-nums';
	const hinweisFehler = $derived<string[]>(form && 'fehler' in form ? (form.fehler ?? []) : []);
</script>

<svelte:head><title>Rechnung bearbeiten · Rechenschaft</title></svelte:head>

<svelte:window
	onbeforeunload={(e) => {
		if (geaendert) e.preventDefault();
	}}
/>

<form
	method="POST"
	action={aktion('speichern')}
	use:enhance={() =>
		async ({ update, result }) => {
			// vor update(): eine Weiterleitung nach dem Speichern ist kein „Verlassen ohne Speichern“
			if (result.type === 'success' || result.type === 'redirect') geaendert = false;
			await update({ reset: false });
		}}
	oninput={aendern}
>
	<input type="hidden" name="kundeId" value={kundeId ?? ''} />
	<input type="hidden" name="positionen" value={JSON.stringify(positionen)} />

	<Kopfzeile
		titel="Bearbeiten"
		pfad={[
			{ label: 'Rechnungen', href: '/rechnungen' },
			{ label: r.nummer ? `Rechnung ${r.nummer}` : 'Entwurf', href: `/rechnungen/${r.id}` }
		]}
	>
		{#snippet aktionen()}
			<div class="text-right">
				<div class="flex gap-2">
					<button class="knopf-sekundaer">Speichern</button>
					<button name="danach" value="ansicht" class="knopf-primaer">Speichern & Vorschau</button>
				</div>
				{#if form && 'gespeichert' in form}{#key form}<Hinweis />{/key}{/if}
			</div>
		{/snippet}
	</Kopfzeile>

	<main class="p-3 md:px-6 md:py-4">
		{#each absprachen as v (v.id)}
			<div
				class="mx-auto mb-4 max-w-5xl rounded-lg border border-teal-200 bg-teal-50 p-4 text-sm text-teal-900"
			>
				<p class="font-medium">
					Vereinbarung {v.kundeId === kundeId ? 'mit diesem Kunden' : `für ${v.kundeName}`} (seit {formatDatum(
						v.gueltigAb
					)}):
				</p>
				<p class="mt-1">
					{[
						v.stundensatzCent !== null ? `Stundensatz ${formatEuro(v.stundensatzCent)}` : '',
						`Rechnung an ${v.empfaengerName ?? v.kundeName}`,
						v.rhythmusTitel,
						v.umfang
					]
						.filter(Boolean)
						.join(' · ')}
				</p>
				{#if !v.gewerblich}
					<p class="mt-1 font-medium text-klaeren">
						Nicht gewerblich vereinbart (z. B. Minijob/privat) – dafür keine Rechnung stellen.
					</p>
				{/if}
				{#if v.rechnungsempfaengerId && v.kundeId === kundeId}
					<p class="mt-1 text-klaeren">
						Laut Vereinbarung geht die Rechnung an {v.empfaengerName} – nicht an diesen Kunden.
					</p>
				{/if}
				<a
					href={resolve(`kunden/${v.kundeId}?tab=notizen`)}
					class="mt-1 inline-block text-teal-700 underline"
					target="_blank"
					rel="noopener">Notizen & Vereinbarungen ansehen</a
				>
			</div>
		{/each}
		{#if hinweisFehler.length}
			<div
				class="mx-auto mb-4 max-w-5xl rounded-lg border border-rot bg-rot-hell p-4 text-sm text-rot"
				role="alert"
			>
				<p class="font-medium">Nicht gespeichert:</p>
				<ul class="list-inside list-disc">
					{#each hinweisFehler as f (f)}<li>{f}</li>{/each}
				</ul>
			</div>
		{/if}

		<div
			class="mx-auto max-w-5xl space-y-6 blatt border-dashed px-4 py-6 md:space-y-8 md:px-12 md:py-10"
		>
			<!-- Kopf: Logo/Firmenname kommt aus den Einstellungen -->
			<p class="text-center text-xl text-leise">{data.firma.name}</p>

			<div class="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
				<!-- Empfänger -->
				<div>
					<p class="truncate text-klein text-leise">
						{[data.firma.name, data.firma.strasse, [data.firma.plz, data.firma.ort].join(' ')]
							.filter((x) => x.trim())
							.join(' · ')}
					</p>
					{#if kunde}
						<div
							class="group relative mt-2 rounded border border-transparent p-1 hover:border-linie"
						>
							{#each anschrift(kunde) as z, i (i)}<div>{z}</div>{/each}
							<button
								type="button"
								class="mt-1 knopf-sekundaer"
								onclick={() => {
									kundeId = null;
									aendern();
								}}>Anderen Kunden wählen</button
							>
						</div>
						{#if kunde.anmerkungAnzeigen && kunde.anmerkung}<p
								class="mt-2 rounded bg-klaeren-hell p-2 text-klein text-klaeren"
							>
								Anmerkung: {kunde.anmerkung}
							</p>{/if}
						{#if kunde.rabattHundertstel}<p class="mt-1 text-klein text-leise">
								Kundenrabatt {kunde.rabattHundertstel / 100} % wird bei Artikeln vorbelegt.
							</p>{/if}
					{:else}
						<div class="mt-2">
							<Auswahlfeld
								optionen={kundenOptionen}
								bind:wert={kundeSuche}
								platzhalter="Kunde suchen (Name, Nr., Ort) …"
								beschriftung="Kunde"
								klasse={feld}
								beiAuswahl={(o) => waehleKunde(o.id)}
							/>
							<a
								href={resolve('/kunden/neu')}
								target="_blank"
								class="mt-1 inline-block text-klein text-teal-700 underline">Neuen Kunden anlegen</a
							>
						</div>
					{/if}
				</div>

				<!-- Infoblock -->
				<div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 text-sm">
					<span class="font-semibold">Rechnungs-Nr.</span><span class="text-right text-leise"
						>wird beim Abschließen vergeben</span
					>
					<span class="font-semibold">Kunden-Nr.</span><span class="text-right"
						>{kunde?.nummer ?? '–'}</span
					>
					<label class="font-semibold" for="rechnungsdatum">Rechnungsdatum</label>
					<input
						id="rechnungsdatum"
						type="date"
						name="rechnungsdatum"
						bind:value={rechnungsdatum}
						required
						class="{feld} text-right"
					/>
					<label class="font-semibold" for="leistungVon"
						>{zeitraum ? 'Leistung von' : 'Leistungsdatum'}</label
					>
					<input
						id="leistungVon"
						type="date"
						name="leistungVon"
						bind:value={leistungVon}
						class="{feld} text-right"
					/>
					{#if zeitraum}
						<label class="font-semibold" for="leistungBis">Leistung bis</label>
						<input
							id="leistungBis"
							type="date"
							name="leistungBis"
							bind:value={leistungBis}
							class="{feld} text-right"
						/>
					{/if}
					<span></span>
					<label class="flex items-center justify-end gap-1.5 text-klein text-leise">
						<input
							type="checkbox"
							bind:checked={zeitraum}
							onchange={() => {
								if (!zeitraum) leistungBis = '';
							}}
							class="rounded border-linie-stark"
						/>Leistungszeitraum
					</label>
					{#if !leistungVon}<span class="col-span-2 text-right text-klein text-leise"
							>Leer = Leistungsdatum entspricht Rechnungsdatum</span
						>{/if}
				</div>
			</div>

			<!-- Titel und Einleitung -->
			<div class="space-y-2">
				<input
					name="titel"
					bind:value={titel}
					class="{feld} text-xl font-normal"
					aria-label="Titel"
				/>
				<textarea
					name="einleitung"
					bind:value={einleitung}
					rows="2"
					class={feld}
					aria-label="Einleitungstext"></textarea>
			</div>

			<!-- Positionen: Spalten nach dem Platz auf dem Blatt, nicht nach der Fensterbreite -->
			<div class="@container">
				<div
					class="grid gap-2 border-b border-linie pb-2 text-sm font-semibold @max-3xl:hidden @3xl:grid-cols-[minmax(0,1fr)_4.5rem_7.5rem_6.5rem_4rem_6.5rem_1.5rem]"
				>
					<span>Bezeichnung</span><span class="text-right">Menge</span><span>Einheit</span><span
						class="text-right">Preis</span
					><span class="text-right">Rabatt %</span><span class="text-right">Gesamt</span><span
					></span>
				</div>
				{#each positionen as p, i (i)}
					<div class="group border-b border-linie py-3">
						<div
							class="grid grid-cols-[repeat(2,minmax(0,1fr))_1.5rem] items-start gap-2 @lg:grid-cols-[repeat(4,minmax(0,1fr))_1.5rem] @3xl:grid-cols-[minmax(0,1fr)_4.5rem_7.5rem_6.5rem_4rem_6.5rem_1.5rem]"
						>
							<div class="@max-lg:col-span-2 @lg:@max-3xl:col-span-4">
								<Auswahlfeld
									optionen={artikelOptionen}
									bind:wert={p.bezeichnung}
									platzhalter="Artikel suchen oder frei eingeben"
									beschriftung="Bezeichnung, Position {i + 1}"
									klasse={feld}
									beiAuswahl={(o) => uebernimmArtikel(i, o.id)}
									beiEingabe={() => {
										if (p.artikelId) {
											p.artikelId = null;
											p.artikelnummer = '';
										}
									}}
								/>
							</div>
							<label class="flex flex-col @3xl:contents"
								><span class="text-klein text-leise @3xl:hidden">Menge</span>
								<input
									bind:value={p.menge}
									inputmode="decimal"
									class={zahlFeld}
									aria-label="Menge Position {i + 1}"
								/></label
							>
							<label class="flex flex-col @3xl:contents"
								><span class="text-klein text-leise @3xl:hidden">Einheit</span>
								<select
									class="{feld} pr-8"
									aria-label="Einheit Position {i + 1}"
									value={p.einheitCode + '|' + p.einheitName}
									onchange={(e) => {
										const [code, ...name] = e.currentTarget.value.split('|');
										p.einheitCode = code;
										p.einheitName = name.join('|');
										aendern();
									}}
								>
									{#if !data.einheiten.some((e) => e.name === p.einheitName && e.codeUnece === p.einheitCode)}<option
											value={p.einheitCode + '|' + p.einheitName}>{p.einheitName || '–'}</option
										>{/if}
									{#each data.einheiten as e (e.id)}<option value={e.codeUnece + '|' + e.name}
											>{e.name}</option
										>{/each}
								</select></label
							>
							<label class="flex flex-col @3xl:contents"
								><span class="text-klein text-leise @3xl:hidden">Preis</span>
								<input
									bind:value={p.preis}
									inputmode="decimal"
									placeholder="0,00"
									class={zahlFeld}
									aria-label="Preis Position {i + 1}"
								/></label
							>
							<label class="flex flex-col @3xl:contents"
								><span class="text-klein text-leise @3xl:hidden">Rabatt %</span>
								<input
									bind:value={p.rabatt}
									inputmode="decimal"
									placeholder="–"
									class={zahlFeld}
									aria-label="Rabatt Position {i + 1}"
								/></label
							>
							<span class="py-1 text-right tabular-nums @max-lg:col-span-2 @lg:@max-3xl:col-span-4"
								><span class="mr-1 text-klein text-leise @3xl:hidden">Gesamt</span>{zeilenGesamt(
									i
								)}</span
							>
							<div
								class="flex flex-col items-center gap-1 text-leise @max-3xl:row-span-3 @max-3xl:row-start-1 @max-3xl:gap-2 @max-lg:col-start-3 @lg:@max-3xl:col-start-5"
							>
								<button
									type="button"
									title="Nach oben"
									class="knopf-symbol size-6"
									onclick={() => verschiebe(i, -1)}>↑</button
								>
								<button
									type="button"
									title="Position entfernen"
									class="knopf-symbol size-6 hover:border-rot hover:text-rot"
									onclick={() => {
										positionen.splice(i, 1);
										if (!positionen.length) positionen.push(leerePosition());
										aendern();
									}}>✕</button
								>
								<button
									type="button"
									title="Nach unten"
									class="knopf-symbol size-6"
									onclick={() => verschiebe(i, 1)}>↓</button
								>
							</div>
						</div>
						<textarea
							bind:value={p.beschreibung}
							rows={Math.max(2, p.beschreibung.split('\n').length)}
							placeholder="Beschreibung zu dieser Position (optional)"
							class="{feld} mt-1 text-sm text-leise"
							aria-label="Beschreibung Position {i + 1}"></textarea>
						{#if auswertung.fehler[i]}<p class="mt-1 text-klein text-rot">
								{auswertung.fehler[i]}
							</p>{/if}
					</div>
				{/each}
				<button
					type="button"
					class="mt-3 knopf-sekundaer"
					onclick={() => {
						positionen.push(leerePosition());
						aendern();
					}}
				>
					Position hinzufügen
				</button>
				<InfoTipp
					text="Beschreibung formatieren: **fett**, *kursiv*, Zeile beginnt mit * oder - = Aufzählung, 1. = Nummerierung, Leerzeile = neuer Absatz."
				/>
				{#if !einheitStandard}<p class="mt-2 text-klein text-klaeren">
						Keine Einheiten angelegt.
					</p>{/if}

				<div class="mt-6 ml-auto w-full max-w-72 space-y-1 text-sm">
					{#if !data.kleinunternehmer}
						<div class="flex justify-between">
							<span>Netto</span><span class="tabular-nums">{formatEuro(summen.nettoCent)}</span>
						</div>
						<div class="flex justify-between">
							<span>Umsatzsteuer</span><span class="tabular-nums"
								>{formatEuro(summen.steuerCent)}</span
							>
						</div>
					{/if}
					<div class="flex justify-between border-t border-linie-stark pt-2 font-semibold">
						<span>Gesamt</span><span class="endsumme tabular-nums"
							>{formatEuro(summen.bruttoCent)}</span
						>
					</div>
				</div>
			</div>

			<!-- Zahlungsbedingung und Schlusstext -->
			<div class="space-y-3 text-sm">
				<label class="block">
					<span class="font-semibold">Zahlungsbedingung</span>
					<select name="zahlungsbedingungId" bind:value={zahlungsbedingungId} class="{feld} mt-1">
						{#each data.zahlungsbedingungen as b (b.id)}<option value={b.id}>{b.name}</option
							>{/each}
					</select>
				</label>
				{#if bedingung}
					{@const f = faelligkeit(bedingung, rechnungsdatum)}
					<p class="text-leise">
						<TextVorschau
							text={bedingung.textVorlage || STANDARDTEXTE[bedingung.art]}
							werte={{
								rechnung_nr: '[Nr.]',
								faelligkeit: f ? formatDatum(f) : '',
								zahlungsziel_tage: bedingung.tage,
								rechnungsdatum: formatDatum(rechnungsdatum)
							}}
						/>
					</p>
				{/if}
				{#if data.kleinunternehmer}<p class="text-leise">
						Gemäß § 19 Abs. 1 UStG wird keine Umsatzsteuer berechnet. <span
							class="text-klein text-leise">(automatisch)</span
						>
					</p>{/if}
				<textarea
					name="schlusstext"
					bind:value={schlusstext}
					rows="3"
					class={feld}
					aria-label="Schlusstext"></textarea>
				{#if page.data.module?.erechnung}
					<label class="flex items-start gap-2 rounded-md border border-linie p-3">
						<input type="hidden" name="eRechnungSchalter" value="1" />
						<input
							type="checkbox"
							name="eRechnung"
							checked={r.eRechnung}
							onchange={() => (geaendert = true)}
							class="mt-0.5 rounded border-linie-stark"
						/>
						<span>
							<span class="font-semibold">Als E-Rechnung ausstellen</span>
							<InfoTipp
								text="Erzeugt beim Abschließen zusätzlich eine XRechnung (XML), die auch ins PDF eingebettet wird. Für Kleinunternehmer freiwillig (§ 34a UStDV); an Unternehmen ohne Zustimmung, an Privatkunden nur mit deren Zustimmung. Nötig: E-Mail des Kunden sowie eigene E-Mail, Telefon, Steuernummer und IBAN."
							/>
							<span class="block text-klein text-leise"
								>XRechnung 3.0 (XML), auch im PDF eingebettet</span
							>
						</span>
					</label>
				{/if}
			</div>

			<p class="border-t border-linie pt-4 text-center text-klein text-leise">
				Fußzeile mit Firmen- und Bankdaten aus den Einstellungen
			</p>
		</div>
	</main>
</form>
