<script lang="ts">
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import TextVorschau from '#lib/components/TextVorschau.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { PLATZHALTER } from '#lib/domain/platzhalter.js';
	import { addiereTage, formatDatum, heuteIso } from '#lib/domain/datum.js';
	import { STANDARDTEXTE } from '#lib/domain/zahlungsbedingung.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const heute = heuteIso();
	const beispiel = $derived({
		rechnung_nr: '0089',
		rechnungsdatum: formatDatum(heute),
		faelligkeit: formatDatum(addiereTage(heute, 14)),
		zahlungsziel_tage: 14,
		betrag: '350,00 €',
		kunde: 'Beispiel GmbH',
		anrede: 'Sehr geehrte Damen und Herren',
		firma: data.firma.name,
		iban: data.firma.iban,
		bic: data.firma.bic,
		bank: data.firma.bankName,
		steuernummer: data.firma.steuernummer,
		storno_zu_nr: '0081',
		storno_zu_datum: formatDatum(heute)
	});
	const beispielFuer = (art: string, tage: number) => ({
		...beispiel,
		zahlungsziel_tage: tage,
		faelligkeit: art === 'tage' ? formatDatum(addiereTage(heute, tage)) : formatDatum(heute)
	});

	const namen: Record<string, [string, string]> = {
		'rechnung.einleitung': ['Einleitungstext', 'Steht über den Rechnungspositionen.'],
		'rechnung.schluss': ['Schlusstext', 'Steht am Ende, nach Zahlungshinweis und § 19-Hinweis.'],
		'rechnung.email_betreff': ['E-Mail-Betreff', 'Beim Versand einer Rechnung.'],
		'rechnung.email_text': ['E-Mail-Text', 'Beim Versand einer Rechnung.'],
		'storno.einleitung': [
			'Stornorechnung: Einleitungstext',
			'Steht über den stornierten Positionen.'
		],
		'storno.email_betreff': [
			'Stornorechnung: E-Mail-Betreff',
			'Beim Versand einer Stornorechnung.'
		],
		'angebot.einleitung': [
			'Angebot: Einleitung',
			'Steht nach der Anrede über den Positionen (Anrede wird je Kunde vorgeschlagen).'
		],
		'angebot.hinweise': [
			'Angebot: Hinweise',
			'Nach dem § 19-Hinweis, z. B. Preisänderungen und Zahlungsziel. Die Gültigkeit folgt automatisch.'
		],
		'angebot.schluss': [
			'Angebot: Grußformel',
			'Am Ende. {unterschrift} setzt das Unterschrift-Bild aus „Firma & Bank“ ein.'
		]
	};
	const faelligkeitText = (art: string, tage: number) =>
		({
			tage: `${tage} Tage nach Rechnungsdatum`,
			sofort: 'Sofort',
			vorkasse: 'Vorkasse',
			keine: 'Keine Angabe'
		})[art] ?? art;

	let textInBearbeitung = $state<number | null>(null);
	let bedingungInBearbeitung = $state<number | null>(null); // 0 = neu
	let entwurf = $state({ name: '', art: 'tage', tage: 14, textVorlage: '' });

	function bearbeiteBedingung(b: {
		id: number;
		name: string;
		art: string;
		tage: number;
		textVorlage: string;
	}) {
		entwurf = { name: b.name, art: b.art, tage: b.tage || 14, textVorlage: b.textVorlage };
		bedingungInBearbeitung = b.id;
	}

	const nachSpeichern =
		(schliessen: () => void) =>
		() =>
		async ({
			result,
			update
		}: {
			result: { type: string };
			update: (o?: { reset?: boolean }) => Promise<void>;
		}) => {
			await update({ reset: false });
			if (result.type === 'success') schliessen();
		};

	const knopfPrimaer =
		'rounded-full bg-teal-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-teal-800';
	const knopfSekundaer =
		'rounded-full border border-stone-300 px-4 py-1.5 text-sm text-stone-700 hover:border-stone-400 hover:bg-stone-100';
	const feld =
		'mt-1 w-full rounded-md border-stone-300 text-sm focus:border-teal-600 focus:ring-teal-600';
</script>

<svelte:head><title>Texte & Zahlungsbedingungen · Rechenschaft</title></svelte:head>

<div class="mx-auto max-w-4xl space-y-8">
	<!-- ============================ Zahlungsbedingungen -->
	<section class="rounded-lg bg-white shadow-sm">
		<div
			class="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 p-4 md:p-6"
		>
			<div>
				<h2 class="ueberschrift-abschnitt">Zahlungsbedingungen</h2>
				<p class="mt-1 text-sm text-stone-500">
					Werden pro Rechnung ausgewählt. Die Fälligkeit zählt ab dem Rechnungsdatum.
				</p>
			</div>
			{#if bedingungInBearbeitung !== 0}
				<button
					type="button"
					class={knopfPrimaer}
					onclick={() =>
						bearbeiteBedingung({ id: 0, name: '', art: 'tage', tage: 14, textVorlage: '' })}
					>+ Neue Zahlungsbedingung</button
				>
			{/if}
		</div>

		{#snippet editor(id: number)}
			<form
				method="POST"
				action={aktion('bedingung')}
				use:enhance={nachSpeichern(() => (bedingungInBearbeitung = null))}
				class="space-y-4 bg-stone-50 p-6"
			>
				<input type="hidden" name="id" value={id} />
				<p class="text-sm font-medium text-stone-700">
					{id === 0 ? 'Neue Zahlungsbedingung' : 'Zahlungsbedingung bearbeiten'}
				</p>
				<div class="grid gap-4 md:grid-cols-[1fr_1fr_8rem]">
					<label class="block text-sm text-stone-700"
						>Name (nur für dich)<input
							name="name"
							bind:value={entwurf.name}
							required
							class={feld}
						/></label
					>
					<label class="block text-sm text-stone-700"
						>Fälligkeit
						<select name="art" bind:value={entwurf.art} class={feld}>
							<option value="tage">Nach Anzahl Tagen</option><option value="sofort">Sofort</option
							><option value="vorkasse">Vorkasse</option><option value="keine">Keine Angabe</option>
						</select>
					</label>
					{#if entwurf.art === 'tage'}<label class="block text-sm text-stone-700"
							>Tage<input
								name="tage"
								type="number"
								min="1"
								max="365"
								bind:value={entwurf.tage}
								class={feld}
							/></label
						>{/if}
				</div>
				<label class="block text-sm text-stone-700"
					>Text auf der Rechnung <span class="text-stone-500"
						>– leer lassen für den Standardtext</span
					>
					<textarea
						name="textVorlage"
						rows="2"
						bind:value={entwurf.textVorlage}
						placeholder={STANDARDTEXTE[entwurf.art as keyof typeof STANDARDTEXTE]}
						class={feld}></textarea>
				</label>
				<div class="rounded-md border border-dashed border-stone-300 bg-white p-3 text-sm">
					<p class="mb-1 text-xs font-medium tracking-wide text-stone-500 uppercase">
						Vorschau auf der Rechnung
					</p>
					<TextVorschau
						text={entwurf.textVorlage || STANDARDTEXTE[entwurf.art as keyof typeof STANDARDTEXTE]}
						werte={beispielFuer(entwurf.art, entwurf.tage)}
					/>
				</div>
				<div class="flex justify-end gap-2">
					<button
						type="button"
						class={knopfSekundaer}
						onclick={() => (bedingungInBearbeitung = null)}>Abbrechen</button
					>
					<button class={knopfPrimaer}>{id === 0 ? 'Hinzufügen' : 'Speichern'}</button>
				</div>
				{#if form?.bereich === 'bedingung' && form.id === id && 'fehler' in form}<Hinweis
						art="fehler"
						text={form.fehler}
					/>{/if}
			</form>
		{/snippet}

		{#if bedingungInBearbeitung === 0}{@render editor(0)}{/if}

		<ul class="divide-y divide-stone-200">
			{#each data.bedingungen as b (b.id)}
				<li>
					{#if bedingungInBearbeitung === b.id}
						{@render editor(b.id)}
					{:else}
						<div class="grid gap-3 p-6 md:grid-cols-[14rem_1fr_auto] md:items-start">
							<div>
								<p class="font-medium">
									{b.name}{#if b.istStandard}<span
											class="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-medium text-teal-800"
											>Standard</span
										>{/if}
								</p>
								<p class="text-sm text-stone-500">{faelligkeitText(b.art, b.tage)}</p>
							</div>
							<p class="text-sm text-stone-700">
								<TextVorschau
									text={b.textVorlage || STANDARDTEXTE[b.art]}
									werte={beispielFuer(b.art, b.tage)}
								/>
							</p>
							<div>
								<div class="flex flex-wrap justify-end gap-2">
									<button type="button" class={knopfSekundaer} onclick={() => bearbeiteBedingung(b)}
										>Bearbeiten</button
									>
									{#if !b.istStandard}
										<form method="POST" action={aktion('standard')} use:enhance>
											<input type="hidden" name="id" value={b.id} /><button class={knopfSekundaer}
												>Als Standard</button
											>
										</form>
										{#if b.verwendet === 0}
											<form
												method="POST"
												action={aktion('loeschen')}
												use:enhance={mitBestaetigung(`„${b.name}“ löschen?`)}
											>
												<input type="hidden" name="id" value={b.id} /><button
													class="rounded-full px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
													aria-label="{b.name} löschen">Löschen</button
												>
											</form>
										{/if}
									{/if}
								</div>
								{#if form?.bereich === 'bedingung' && form.id === b.id && 'gespeichert' in form}{#key form}<Hinweis
										/>{/key}{/if}
								{#if form?.bereich === 'liste' && form.id === b.id && 'fehler' in form}<Hinweis
										art="fehler"
										text={form.fehler}
									/>{/if}
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	</section>

	<!-- ============================ Textbausteine -->
	<section class="rounded-lg bg-white shadow-sm">
		<div class="border-b border-stone-200 p-6">
			<h2 class="ueberschrift-abschnitt">Textbausteine</h2>
			<p class="mt-1 text-sm text-stone-500">
				Vorbelegung für neue Rechnungen, in jeder Rechnung einzeln änderbar. Der Hinweis nach § 19
				UStG und der Zahlungstext werden automatisch ergänzt.
			</p>
		</div>
		<ul class="divide-y divide-stone-200">
			{#each data.texte as t (t.id)}
				{@const [titel, hinweis] = namen[`${t.dokumenttyp}.${t.schluessel}`] ?? [
					`${t.dokumenttyp} ${t.schluessel}`,
					''
				]}
				<li class="p-6">
					<div class="flex items-start justify-between gap-4">
						<div>
							<p class="font-medium">{titel}</p>
							<p class="text-xs text-stone-500">{hinweis}</p>
						</div>
						{#if textInBearbeitung !== t.id}
							<div class="text-right">
								<button
									type="button"
									class={knopfSekundaer}
									onclick={() => (textInBearbeitung = t.id)}>Bearbeiten</button
								>
								{#if form?.bereich === 'text' && form.id === t.id && 'gespeichert' in form}{#key form}<Hinweis
										/>{/key}{/if}
							</div>
						{/if}
					</div>
					{#if textInBearbeitung === t.id}
						<form
							method="POST"
							action={aktion('text')}
							use:enhance={nachSpeichern(() => (textInBearbeitung = null))}
							class="mt-3 space-y-3"
						>
							<input type="hidden" name="id" value={t.id} />
							<textarea name="text" rows={t.schluessel === 'email_text' ? 6 : 3} class={feld}
								>{t.text}</textarea
							>
							<details class="text-xs text-stone-600">
								<summary class="cursor-pointer">Verfügbare Platzhalter</summary>
								<ul class="mt-2 grid grid-cols-2 gap-1">
									{#each Object.entries(PLATZHALTER) as [k, l] (k)}<li>
											<code class="rounded bg-stone-100 px-1">{`{${k}}`}</code>
											{l}
										</li>{/each}
								</ul>
							</details>
							<div class="flex justify-end gap-2">
								<button
									type="button"
									class={knopfSekundaer}
									onclick={() => (textInBearbeitung = null)}>Abbrechen</button
								>
								<button class={knopfPrimaer}>Speichern</button>
							</div>
						</form>
					{:else}
						<p class="mt-3 rounded-md bg-stone-50 p-3 text-sm text-stone-800">
							<TextVorschau text={t.text} werte={beispiel} />
						</p>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
</div>
