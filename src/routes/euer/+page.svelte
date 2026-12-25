<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ResolvedPathname } from '$app/types';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Menue from '#lib/components/Menue.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { formatEuro } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import { formatKurs, formatWaehrung, FINANZIERUNGSARTEN, KURS_SKALA } from '#lib/domain/euer.js';
	import { METHODEN } from '#lib/domain/afa.js';
	import { EUER_ZEILEN, anzeigeWert } from '#lib/domain/euerZeilen.js';
	import Steuerschaetzung from '#lib/components/Steuerschaetzung.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const b = $derived(data.bericht);
	const e = $derived(b.ergebnis);
	let kursEingabe = $derived(b.kurs ? formatKurs(b.kurs.kursE8) : '');
	const kehrwert = $derived.by(() => {
		const n = Number(kursEingabe.replace(/\s/g, '').replace(',', '.'));
		return n > 0 ? formatKurs(Math.round(KURS_SKALA / n), 6) : null;
	});
	const meldung = (bereich: string) =>
		form && 'bereich' in form && form.bereich === bereich ? form : null;

	// Cash-Flow-Rechnung nur auf Wunsch (Einstellung je Browser); im Druck nie
	const cfStart = EUER_ZEILEN.findIndex((z) => z.art === 'kopf' && z.text === 'Cash-Flow-Rechnung');
	const gewinnZeilen = EUER_ZEILEN.slice(0, cfStart);
	const cashFlowZeilen = EUER_ZEILEN.slice(cfStart);
	let cashFlow = $state(false);
	onMount(() => {
		try {
			cashFlow = localStorage.getItem('euer-cashflow') === '1';
		} catch {
			/* ohne Speicher: ausgeblendet */
		}
	});
	function cashFlowUmschalten(an: boolean) {
		cashFlow = an;
		try {
			localStorage.setItem('euer-cashflow', an ? '1' : '0');
		} catch {
			/* Einstellung wird dann nicht gemerkt */
		}
	}

	// Aufklappbare Listen: Summe im zugeklappten Kopf, aufgeklappt als letzte Zeile
	let offen = $state({ anlagen: true, einnahmen: false, ausgaben: false, finanzierungen: false });
	const summen = $derived({
		ak: b.anlagenverzeichnis.reduce((x, a) => x + a.anschaffungskostenCent, 0),
		anfang: b.anlagenverzeichnis.reduce((x, a) => x + a.restwertAnfangCent, 0),
		afa: b.anlagenverzeichnis.reduce((x, a) => x + a.afaCent, 0),
		ende: b.anlagenverzeichnis.reduce((x, a) => x + a.restwertEndeCent, 0),
		einnahmen: b.einnahmen.reduce((x, z) => x + z.betragCent, 0),
		ausgaben: b.ausgaben.reduce((x, a) => x + a.betragBruttoCent, 0),
		finanzierungen: b.finanzierungen.reduce((x, f) => x + f.wirkungCent, 0)
	});
</script>

<svelte:head><title>EÜR {b.jahr} · Rechenschaft</title></svelte:head>

<Kopfzeile titel="EÜR {b.jahr}">
	{#snippet aktionen()}
		<label class="flex items-center gap-2 text-sm text-leise print:hidden"
			><span class="max-md:sr-only">Berichtsjahr</span><select
				class="feld w-auto pr-9"
				value={b.jahr}
				onchange={(ev) => goto(resolve(`euer?jahr=${ev.currentTarget.value}`))}
			>
				{#each data.jahre as j (j)}<option value={j}>{j}</option>{/each}
			</select></label
		>
		<button type="button" onclick={() => print()} class="knopf-sekundaer print:hidden"
			><Icon name="drucken" klasse="size-4" />Drucken</button
		>
		<div class="print:hidden">
			<Menue klasse="knopf-primaer">
				{#snippet knopf()}Exportieren{/snippet}
				<a href={resolve(`euer/steuerberatung?jahr=${b.jahr}`)} class="menue-eintrag"
					>Für die Steuerberatung …<span class="block text-hinweis"
						>{data.datevBereit
							? 'Belege prüfen, dann DATEV-Stapel und Belege'
							: 'Belege prüfen und DATEV einrichten'}</span
					></a
				>
				<a href={resolve(`euer/belege?jahr=${b.jahr}`)} download class="menue-eintrag"
					>Belege und EÜR (ZIP)</a
				>
				<a href={resolve(`euer/xlsx?jahr=${b.jahr}`)} download class="menue-eintrag"
					>EÜR als Excel-Datei</a
				>
				<a href={resolve(`euer/csv?jahr=${b.jahr}`)} download class="menue-eintrag"
					>EÜR als CSV-Datei</a
				>
			</Menue>
		</div>
	{/snippet}
</Kopfzeile>

{#snippet euerZeile(z: (typeof EUER_ZEILEN)[number], nichtDrucken = false)}
	{#if z.art === 'kopf'}
		<tr class={nichtDrucken ? 'print:hidden' : ''}
			><td colspan="3" class="pt-4 pb-2 ueberschrift-teil">{z.text}</td></tr
		>
	{:else if z.feld}
		{@const wert = anzeigeWert(z.feld, e[z.feld])}
		<tr
			class="{z.art === 'posten'
				? 'border-t border-linie'
				: z.art === 'summe'
					? 'border-t border-linie-stark font-semibold'
					: 'border-t-2 border-stone-800 text-base font-semibold'} {nichtDrucken
				? 'print:hidden'
				: ''}"
		>
			<td class="py-1.5 {z.art === 'posten' ? 'pl-2 md:pl-4' : ''}">
				{z.text}{#if z.erklaerung}<span
						class="ml-2 text-klein font-normal text-leise max-md:ml-0 max-md:block"
						>{z.erklaerung}</span
					>{/if}
			</td>
			<td class="py-1.5 pl-2 text-right whitespace-nowrap tabular-nums"
				><span class:endsumme={z.art === 'ergebnis'}>{formatEuro(wert)}</span></td
			>
			{#if b.fremd}<td class="py-1.5 pl-3 text-right tabular-nums md:pl-6"
					><span class:endsumme={z.art === 'ergebnis'}
						>{formatWaehrung(anzeigeWert(z.feld, b.fremd[z.feld as string]), b.waehrung)}</span
					></td
				>{/if}
		</tr>
	{/if}
{/snippet}

{#snippet posten(
	datum: string,
	nr: string,
	href: ResolvedPathname,
	text: string,
	zusatz: string,
	betrag: number
)}
	<!-- mobil zweizeilig (Text + Betrag, darunter Datum · Nr.), ab md als Spalten -->
	<li class="flex items-baseline gap-3 border-t border-linie py-1.5">
		<a
			{href}
			class="min-w-0 flex-1 hover:underline md:grid md:grid-cols-[6.5rem_4rem_1fr] md:gap-3"
		>
			<span class="block truncate md:order-3"
				>{text}{#if zusatz}<span class="ml-2 text-leise">{zusatz}</span>{/if}</span
			>
			<span class="block text-klein text-leise tabular-nums md:hidden"
				>{datum}{nr ? ` · Nr. ${nr}` : ''}</span
			>
			<span class="hidden tabular-nums md:order-1 md:block">{datum}</span>
			<span class="hidden tabular-nums md:order-2 md:block">{nr}</span>
		</a>
		<span class="whitespace-nowrap tabular-nums">{formatEuro(betrag)}</span>
	</li>
{/snippet}

{#snippet summe(text: string, betrag: number)}
	<li class="flex border-t-2 border-linie-stark py-1.5 font-semibold">
		<span class="flex-1">{text}</span><span class="endsumme tabular-nums">{formatEuro(betrag)}</span
		>
	</li>
{/snippet}

<main class="mx-auto max-w-5xl space-y-6 p-3 md:p-6 print:p-0">
	{#if b.warnungen.length}
		<div
			class="space-y-1 border-l-4 border-klaeren bg-klaeren-hell px-3 py-2 text-sm text-klaeren print:hidden"
		>
			{#each b.warnungen as w (w)}<p>⚠ {w}</p>{/each}
		</div>
	{/if}

	<section class="blatt p-3 md:p-6 print:shadow-none">
		<div class="mb-2 flex items-center justify-between gap-2 print:hidden">
			<InfoTipp
				text={[
					'Gewinn = Betriebseinnahmen − Betriebsausgaben − Abschreibungen, jeweils nach Zahlungsdatum (§ 11 EStG).',
					cashFlow
						? 'Überschuss/Defizit = Gewinn + Cash-Flow – entspricht der Veränderung deiner Geschäftskonten im Jahr.'
						: '',
					b.kleinunternehmer
						? 'Als Kleinunternehmer ziehst du keine Vorsteuer ab: In der Anlage EÜR trägst du die Ausgaben brutto ein, die Vorsteuerzeile bleibt leer. Die Aufteilung in netto und Vorsteuer dient nur dem Vergleich mit der Excel-Vorlage. (Nach meinem Stand; im Zweifel Finanzamt bzw. Steuerberatung fragen.)'
						: ''
				]
					.filter(Boolean)
					.join('\n\n')}
			/>
			<label class="flex items-center gap-2 text-sm text-leise">
				<input
					type="checkbox"
					class="rounded border-linie-stark"
					checked={cashFlow}
					onchange={(ev) => cashFlowUmschalten(ev.currentTarget.checked)}
				/>
				Cash-Flow-Rechnung anzeigen
			</label>
		</div>
		<div class="overflow-x-auto">
			<table class="w-full text-klein tabular-nums md:text-sm">
				<thead>
					<tr class="text-leise">
						<th class="pb-2 text-left font-semibold"></th>
						<th class="pb-2 text-right font-semibold">EUR</th>
						{#if b.fremd}<th class="pb-2 pl-6 text-right font-semibold">{b.waehrung}</th>{/if}
					</tr>
				</thead>
				<tbody>
					{#each gewinnZeilen as z, i (i)}{@render euerZeile(z)}{/each}
					{#if cashFlow}
						{#each cashFlowZeilen as z, i (i)}{@render euerZeile(z, true)}{/each}
					{/if}
				</tbody>
			</table>
		</div>
		{#if b.fremd && b.kurs}
			<p class="mt-3 text-klein text-leise">
				Umrechnung mit Jahresmittelkurs {b.jahr}: 1 EUR = {formatKurs(b.kurs.kursE8)}
				{b.waehrung}{b.kurs.quelle ? ` (Quelle: ${b.kurs.quelle})` : ''}.
			</p>
		{/if}
	</section>

	<div class="print:hidden">
		{#key [b.jahr, data.eingaben]}
			<Steuerschaetzung
				jahr={b.jahr}
				eingaben={data.eingaben}
				s={data.schaetzung}
				meldung={meldung('schaetzung') as { fehler?: string; gespeichert?: boolean } | null}
			/>
		{/key}
	</div>

	<section class="grid gap-6 blatt p-4 md:p-6 lg:grid-cols-2 print:hidden">
		<form
			method="POST"
			action={aktion('waehrung')}
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
		>
			<h2 class="ueberschrift-abschnitt">
				Zusätzliche Währung
				<InfoTipp text="z. B. CHF für eine Steuererklärung in der Schweiz. Leer lassen = keine." />
			</h2>
			<div class="mt-3 flex flex-wrap items-end gap-3">
				<label class="text-sm font-semibold text-stone-700"
					>Währungscode<input
						name="waehrung"
						value={b.waehrung}
						maxlength="3"
						placeholder="CHF"
						class="mt-1 block feld w-28"
					/></label
				>
				<button class="knopf-sekundaer">Währung speichern</button>
			</div>
			{#if meldung('waehrung')?.fehler}<Hinweis
					art="fehler"
					text={String(meldung('waehrung')?.fehler)}
				/>{:else if meldung('waehrung')}<Hinweis />{/if}
		</form>
		{#if b.waehrung}
			<form
				method="POST"
				action={aktion('kurs')}
				use:enhance={() =>
					async ({ update }) =>
						update({ reset: false })}
			>
				<h2 class="ueberschrift-abschnitt">Jahresmittelkurs {b.jahr}</h2>
				<input type="hidden" name="jahr" value={b.jahr} />
				<div class="mt-3 flex flex-wrap items-end gap-2 text-sm">
					<span class="pb-2">1 EUR =</span>
					<input
						name="kurs"
						bind:value={kursEingabe}
						inputmode="decimal"
						placeholder="0,95238254"
						class="feld w-36"
					/>
					<span class="pb-2">{b.waehrung}</span>
				</div>
				{#if kehrwert}<p class="mt-1 text-klein text-leise">
						entspricht 1 {b.waehrung} = {kehrwert} EUR
					</p>{/if}
				<label class="mt-3 feld-label"
					>Quelle <span class="font-normal text-leise">(optional)</span><input
						name="quelle"
						value={b.kurs?.quelle ?? ''}
						placeholder="z. B. ESTV Jahresmittelkurs"
						class="mt-1 block feld"
					/></label
				>
				<div class="mt-3 flex flex-wrap gap-2">
					<button class="knopf-sekundaer">Kurs speichern</button>
					{#if b.kurs}<button name="loeschen" value="1" class="knopf-gefahr">Kurs entfernen</button
						>{/if}
				</div>
				{#if meldung('kurs')?.fehler}<Hinweis
						art="fehler"
						text={String(meldung('kurs')?.fehler)}
					/>{:else if meldung('kurs')}<Hinweis />{/if}
			</form>
		{/if}
	</section>

	<details class="group blatt p-4 md:p-6 print:hidden" bind:open={offen.anlagen}>
		<summary
			class="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2 ueberschrift-abschnitt"
		>
			<span class="text-sm text-leise transition-transform group-open:rotate-90">▸</span>
			Anlagenverzeichnis {b.jahr}
			<span class="text-sm font-normal text-leise">({b.anlagenverzeichnis.length})</span>
			{#if !offen.anlagen}<span class="ml-auto text-base font-semibold text-stone-700 tabular-nums"
					>Σ AfA {formatEuro(summen.afa)}</span
				>{/if}
		</summary>
		{#if b.anlagenverzeichnis.length}
			<div class="mt-3 overflow-x-auto">
				<table class="kontotabelle whitespace-nowrap">
					<thead class="text-left text-leise">
						<tr>
							<th class="py-1 font-semibold">Bezeichnung</th>
							<th class="py-1 font-semibold">Angeschafft</th>
							<th class="py-1 font-semibold">Methode</th>
							<th class="py-1 text-right font-semibold">AK</th>
							<th class="py-1 text-right font-semibold">Restwert 01.01.</th>
							<th class="py-1 text-right font-semibold">AfA</th>
							<th class="py-1 text-right font-semibold">Restwert 31.12.</th>
						</tr>
					</thead>
					<tbody>
						{#each b.anlagenverzeichnis as a (a.id)}
							<tr class="border-t border-linie">
								<td class="py-1"
									><a href={resolve(`anlagen/${a.id}`)} class="text-teal-800 hover:underline"
										>{a.bezeichnung}</a
									></td
								>
								<td class="py-1 tabular-nums">{formatDatum(a.anschaffungsdatum)}</td>
								<td class="py-1">{METHODEN[a.methode].kurz}</td>
								<td class="py-1 text-right tabular-nums">{formatEuro(a.anschaffungskostenCent)}</td>
								<td class="py-1 text-right tabular-nums">{formatEuro(a.restwertAnfangCent)}</td>
								<td class="py-1 text-right tabular-nums">{formatEuro(a.afaCent)}</td>
								<td class="py-1 text-right tabular-nums">{formatEuro(a.restwertEndeCent)}</td>
							</tr>
						{/each}
					</tbody><tfoot
						><tr>
							<td class="py-1" colspan="3">Summe</td>
							<td class="py-1 text-right tabular-nums"
								><span class="endsumme">{formatEuro(summen.ak)}</span></td
							>
							<td class="py-1 text-right tabular-nums"
								><span class="endsumme">{formatEuro(summen.anfang)}</span></td
							>
							<td class="py-1 text-right tabular-nums"
								><span class="endsumme">{formatEuro(summen.afa)}</span></td
							>
							<td class="py-1 text-right tabular-nums"
								><span class="endsumme">{formatEuro(summen.ende)}</span></td
							>
						</tr></tfoot
					>
				</table>
			</div>{:else}
			<p class="mt-2 text-sm text-leise">Keine Anlagen mit Abschreibung in diesem Jahr.</p>
		{/if}
	</details>

	<details class="group blatt p-4 md:p-6 print:hidden" bind:open={offen.einnahmen}>
		<summary
			class="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2 ueberschrift-abschnitt"
		>
			<span class="text-sm text-leise transition-transform group-open:rotate-90">▸</span>
			Einnahmen
			<span class="text-sm font-normal text-leise">({b.einnahmen.length} Zahlungseingänge)</span>
			{#if !offen.einnahmen}<span
					class="ml-auto text-base font-semibold text-stone-700 tabular-nums"
					>Σ {formatEuro(summen.einnahmen)}</span
				>{/if}
		</summary>
		<ul class="mt-3 text-sm">
			{#each b.einnahmen as z (z.id)}
				{@render posten(
					formatDatum(z.datum) + (z.geschaetzt ? ' ⚠' : ''),
					z.nummer ?? '',
					resolve(`rechnungen/${z.rechnungId}`),
					z.kunde,
					'',
					z.betragCent
				)}
			{/each}
			{@render summe('Summe', summen.einnahmen)}
		</ul>
	</details>

	<details class="group blatt p-4 md:p-6 print:hidden" bind:open={offen.ausgaben}>
		<summary
			class="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2 ueberschrift-abschnitt"
		>
			<span class="text-sm text-leise transition-transform group-open:rotate-90">▸</span>
			Ausgaben <span class="text-sm font-normal text-leise">({b.ausgaben.length} bezahlt)</span>
			{#if !offen.ausgaben}<span class="ml-auto text-base font-semibold text-stone-700 tabular-nums"
					>Σ {formatEuro(summen.ausgaben)}</span
				>{/if}
		</summary>
		<ul class="mt-3 text-sm">
			{#each b.ausgaben as a (a.id)}
				{@render posten(
					formatDatum(a.zahlungsdatum),
					a.nummer,
					resolve(`ausgaben/${a.id}`),
					a.empfaenger || a.beschreibung,
					a.empfaenger ? a.beschreibung : '',
					a.betragBruttoCent
				)}
			{/each}
			{@render summe('Summe (brutto)', summen.ausgaben)}
		</ul>
	</details>

	<details class="group blatt p-4 md:p-6 print:hidden" bind:open={offen.finanzierungen}>
		<summary
			class="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2 ueberschrift-abschnitt"
		>
			<span class="text-sm text-leise transition-transform group-open:rotate-90">▸</span>
			Finanzierungen
			<span class="text-sm font-normal text-leise">({b.finanzierungen.length})</span>
			{#if !offen.finanzierungen}<span
					class="ml-auto text-base font-semibold text-stone-700 tabular-nums"
					>Σ {formatEuro(summen.finanzierungen)}</span
				>{/if}
		</summary>
		<ul class="mt-3 text-sm">
			{#each b.finanzierungen as f (f.id)}
				{@render posten(
					formatDatum(f.datum),
					'',
					resolve(`finanzierungen/${f.id}`),
					FINANZIERUNGSARTEN[f.art].titel,
					f.beschreibung,
					f.wirkungCent
				)}
			{/each}
			{@render summe('Saldo', summen.finanzierungen)}
		</ul>
	</details>
</main>
