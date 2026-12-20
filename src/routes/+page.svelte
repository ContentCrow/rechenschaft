<script lang="ts">
	import { resolve } from '$app/paths';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import ZeitErfassung from '#lib/components/ZeitErfassung.svelte';
	import NotizVerlauf from '#lib/components/NotizVerlauf.svelte';
	import KontingentAnzeige from '#lib/components/KontingentAnzeige.svelte';
	import MonatsDiagramm from '#lib/components/MonatsDiagramm.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { veraenderungProzent, type Vergleich } from '#lib/domain/dashboard.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { formatDatum, heuteIso } from '#lib/domain/datum.js';
	import { formatEuro } from '#lib/domain/geld.js';
	import { formatDauer } from '#lib/domain/zeit.js';
	import { TODO_FARBEN, farbeVon } from '#lib/domain/todoFarben.js';
	import type { ResolvedPathname } from '$app/types';
	import { mitQuery } from '#lib/domain/query.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const heute = heuteIso();
	const k = $derived(data.kennzahlen);
	const m = $derived(data.module);
	const fehlerVon = (bereich: string) =>
		form && 'bereich' in form && form.bereich === bereich && 'fehler' in form
			? String(form.fehler)
			: null;
	const notizFehler = $derived(
		form && 'bereich' in form && form.bereich === 'notiz' && 'fehler' in form
			? { notizId: Number(form.notizId ?? 0), text: String(form.fehler) }
			: null
	);
	const z = $derived(data.zeitraum);
	/** Link mit geänderten Zeitraum-Parametern (andere Parameter der Seite bleiben weg). */
	const zeitraumLink = (art: string, periode: string | null, vergleich = z.vergleich) =>
		resolve(
			mitQuery('', {
				zeitraum: art,
				periode,
				vergleich: vergleich === 'vorperiode' ? null : vergleich
			})
		);
	const vergleichText = (jetzt: number, vorher: number) => {
		const v = veraenderungProzent(jetzt, vorher);
		return `${z.vergleichTitel}: ${formatEuro(vorher)}${v === null ? '' : ` (${v >= 0 ? '+' : ''}${v} %)`}`;
	};
	const ARTEN = [
		{ wert: 'monat', label: 'Monat' },
		{ wert: 'quartal', label: 'Quartal' },
		{ wert: 'jahr', label: 'Jahr' }
	];
	const ZULETZT_ART = {
		rechnung: 'Rechnung',
		angebot: 'Angebot',
		kunde: 'Kunde',
		ausgabe: 'Ausgabe'
	};
	const wann = (ms: number) => {
		const d = new Date(ms);
		const tag = d.toISOString().slice(0, 10);
		return tag === heute
			? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
			: formatDatum(tag);
	};
</script>

<svelte:head><title>Übersicht · Rechenschaft</title></svelte:head>

{#snippet kachel(titel: string, wert: string, zusatz: string, href: ResolvedPathname)}
	<a {href} class="block rounded-lg bg-white p-4 shadow-sm hover:ring-1 hover:ring-stone-300">
		<span
			class="block text-xs font-medium tracking-wide wrap-break-word hyphens-auto text-stone-500 uppercase"
			>{titel}</span
		>
		<span class="mt-1 block text-2xl font-semibold tabular-nums">{wert}</span>
		{#if zusatz}<span class="mt-0.5 block text-xs text-stone-500">{zusatz}</span>{/if}
	</a>
{/snippet}

<Kopfzeile titel="Übersicht">
	{#snippet aktionen()}
		<a
			href={resolve('/ausgaben/neu')}
			class="flex items-center gap-2 rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 max-sm:px-2.5"
			><Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Ausgabe erfassen</span></a
		>
		<form method="POST" action="{resolve('/rechnungen')}?/neu">
			<button
				class="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 max-sm:px-2.5"
				><Icon name="plus" klasse="size-4" /><span class="max-sm:sr-only">Rechnung erstellen</span
				></button
			>
		</form>
	{/snippet}
</Kopfzeile>
<main class="mx-auto max-w-6xl space-y-4 p-3 md:p-6">
	{#if page.url.searchParams.has('importiert')}
		<p class="rounded-lg bg-teal-50 p-4 text-sm text-teal-900">
			✓ Der Rechenschaft-Export wurde vollständig eingespielt – Daten, Einstellungen und Belege sind
			da.
		</p>
	{/if}

	<!-- 1. Stand heute: was offen ist und was zu tun ist -->
	<section>
		<h2 class="mb-2 ueberschrift-abschnitt">
			Stand heute
			{#if k.ku}<InfoTipp
					text="Kleinunternehmergrenze nach meinem Stand (§ 19 UStG ab 2025): Vorjahresumsatz bis 25.000 €, im laufenden Jahr bis 100.000 €. Grundlage sind die Zahlungseingänge laut EÜR – im Zweifel mit der Steuerberatung klären."
				/>{/if}
		</h2>

		<div class="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
			{@render kachel(
				'Offene Rechnungen',
				formatEuro(k.offenCent),
				k.ueberfaellig
					? `${k.offenAnzahl} offen · ⚠ ${k.ueberfaellig} überfällig (${formatEuro(k.ueberfaelligCent)})`
					: `${k.offenAnzahl} offen, nichts überfällig`,
				resolve('/rechnungen?status=offen')
			)}
			{#if data.sicherung}
				{@render kachel(
					'Datensicherung',
					data.sicherung.zuletzt
						? wann(data.sicherung.zuletzt)
						: data.sicherung.ziele
							? 'Noch nie'
							: 'Einrichten',
					`${data.sicherung.farbe === 'gruen' ? '✓' : '⚠'} ${data.sicherung.text}`,
					resolve('/einstellungen/datensicherung')
				)}
			{/if}
			{#if m.angebote}
				{@render kachel(
					'Offene Angebote',
					formatEuro(k.angeboteOffenCent),
					`${k.angeboteOffenAnzahl} offen${k.angeboteAbgelaufen ? ` · ${k.angeboteAbgelaufen} abgelaufen` : ''}`,
					resolve('/angebote?status=offen')
				)}
			{/if}
			{#if m.zeiten}
				{@render kachel(
					'Zeit diesen Monat',
					`${formatDauer(k.minutenMonat)} Std.`,
					'abgerechnete bzw. erfasste Zeit',
					resolve('/zeiten')
				)}
			{/if}
			{#if k.ku}
				{@render kachel(
					'Kleinunternehmer\u00ADgrenze',
					`${Math.round(k.ku.anteilAnVorjahresgrenze * 100)} %`,
					k.ku.stufe === 'gruen'
						? '✓ von 25.000 € – im Rahmen'
						: k.ku.stufe === 'gelb'
							? '⚠ von 25.000 € – Grenze im Blick behalten'
							: '⚠ Grenze überschritten – bitte prüfen',
					resolve('/euer')
				)}
			{/if}
		</div>
	</section>

	<!-- 2. Zeiterfassung -->
	{#if m.zeiten}
		<ZeitErfassung kunden={data.kunden} fehler={fehlerVon('zeit')} />
		{#if data.kontingentListe.length}
			<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
				<div class="flex items-baseline justify-between gap-3">
					<h2 class="text-sm font-semibold text-stone-600">Zeitkontingente (aktueller Zeitraum)</h2>
					<a href={resolve('/zeiten')} class="text-sm text-teal-700 hover:underline">Alle Zeiten</a>
				</div>
				<ul class="mt-2 grid gap-3 md:grid-cols-2">
					{#each data.kontingentListe as s (s.kundeId)}
						<li>
							<a
								href={resolve(`zeiten?kunde=${s.kundeId}`)}
								class="text-sm text-teal-700 hover:underline">{s.kundeName}</a
							>
							<KontingentAnzeige stand={s} />
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}

	{#if m.todos}
		<!-- 3. To-dos -->
		<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
			<div class="flex items-baseline justify-between gap-3">
				<h2 class="ueberschrift-abschnitt">
					Offene To-dos <span class="text-sm font-normal text-stone-500">({data.todosGesamt})</span>
				</h2>
				<a href={resolve('/todos')} class="text-sm text-teal-700 hover:underline">Alle To-dos</a>
			</div>
			{#if fehlerVon('todo')}<p class="mt-2 text-sm text-red-700">{fehlerVon('todo')}</p>{/if}
			<ul class="mt-3 divide-y divide-stone-100 text-sm">
				{#each data.todos as t (t.id)}
					{@const f = farbeVon(t)}
					<li
						class="flex items-start gap-3 border-l-4 py-2 pl-2 {f
							? TODO_FARBEN[f].karte
							: 'border-l-transparent'}"
					>
						<form method="POST" action={aktion('todoVerschieben')} use:enhance class="pt-0.5">
							<input type="hidden" name="id" value={t.id} />
							<input type="hidden" name="status" value="erledigt" />
							<button
								class="flex size-5 items-center justify-center rounded border border-stone-400 bg-white hover:border-teal-700"
								aria-label="{t.titel} erledigt"
							></button>
						</form>
						<div class="min-w-0 flex-1">
							<p class="font-medium">
								{t.titel}{#if t.status === 'in_arbeit'}<span
										class="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800"
										>in Arbeit</span
									>{/if}
							</p>
							<p class="flex flex-wrap gap-x-3 text-xs text-stone-500">
								{#if t.kundeName && t.kundeId}<a
										href={resolve(`kunden/${t.kundeId}?tab=todos`)}
										class="text-teal-700 hover:underline">{t.kundeName}</a
									>{/if}
								{#if t.kundeId && data.kontingente[t.kundeId]?.kontingent}<KontingentAnzeige
										stand={data.kontingente[t.kundeId]}
										kompakt
									/>{/if}
							</p>
						</div>
						{#if t.faelligAm}<span
								class="text-xs whitespace-nowrap tabular-nums {t.faelligAm < heute
									? 'font-semibold text-red-700'
									: 'text-stone-500'}"
								>{t.faelligAm < heute ? 'überfällig · ' : ''}{formatDatum(t.faelligAm)}</span
							>{/if}
					</li>
				{:else}
					<li class="py-2 text-stone-500">Nichts offen.</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if m.notizen}
		<!-- 4. Letzte Notizen -->
		<NotizVerlauf
			titel="Letzte Notizen"
			alleLink="/notizen"
			notizen={data.notizen}
			todos={data.alleTodosFuerNotizen}
			kunden={data.kunden}
			fehler={notizFehler}
		/>
	{/if}

	<!-- 5. Kennzahlen je Zeitraum -->
	<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
		<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
			<h2 class="ueberschrift-abschnitt">
				Kennzahlen
				<InfoTipp
					text="Nach Zahlungsdatum wie in der EÜR: Einnahmen = Zahlungseingänge, Ausgaben inkl. Vorsteuer und Abschreibungen. Abschreibungen sind monatsgenau verteilt; über ein ganzes Jahr ergeben die Werte exakt die EÜR."
				/>
			</h2>
			<nav class="flex rounded-full border border-stone-300 p-0.5 text-sm" aria-label="Zeitraum">
				{#each ARTEN as a (a.wert)}
					<a
						href={zeitraumLink(a.wert, null)}
						data-sveltekit-reset="false"
						class="rounded-full px-3 py-1 {z.art === a.wert
							? 'bg-teal-700 text-white'
							: 'text-stone-600 hover:text-stone-900'}"
						aria-current={z.art === a.wert ? 'true' : undefined}>{a.label}</a
					>
				{/each}
			</nav>
			<div class="flex items-center gap-1">
				<a
					href={zeitraumLink(z.art, z.zurueck)}
					data-sveltekit-reset="false"
					class="rounded-full p-1.5 text-stone-600 hover:bg-stone-100"
					aria-label="Vorheriger Zeitraum"><Icon name="zurueck" /></a
				>
				<span class="min-w-32 text-center text-sm font-medium tabular-nums"
					>{z.titel}{#if z.laeuft}<span class="text-hinweis font-normal">
							· bis heute</span
						>{/if}</span
				>
				{#if z.vor}
					<a
						href={zeitraumLink(z.art, z.vor)}
						data-sveltekit-reset="false"
						class="rounded-full p-1.5 text-stone-600 hover:bg-stone-100"
						aria-label="Nächster Zeitraum"><Icon name="weiter" /></a
					>
				{:else}
					<span class="p-1.5 text-stone-300" aria-hidden="true"><Icon name="weiter" /></span>
				{/if}
			</div>
			<label class="ml-auto flex items-center gap-2 text-sm text-stone-600"
				>Vergleich
				<select
					class="rounded-md border-stone-300 py-1 text-sm"
					value={z.vergleich}
					onchange={(e) =>
						goto(zeitraumLink(z.art, z.wert, e.currentTarget.value as Vergleich), { reset: false })}
				>
					<option value="vorperiode">Vorperiode</option>
					<option value="vorjahr">Vorjahr</option>
				</select>
			</label>
		</div>

		<div class="mt-4 grid gap-3 sm:grid-cols-3">
			{@render kachel(
				'Einnahmen',
				formatEuro(z.summen.einnahmen),
				vergleichText(z.summen.einnahmen, z.vergleichSummen.einnahmen),
				resolve('/euer')
			)}
			{@render kachel(
				'Ausgaben',
				formatEuro(z.summen.ausgaben),
				vergleichText(z.summen.ausgaben, z.vergleichSummen.ausgaben),
				resolve('/euer')
			)}
			{@render kachel(
				'Gewinn',
				formatEuro(z.summen.gewinn),
				vergleichText(z.summen.gewinn, z.vergleichSummen.gewinn),
				resolve('/euer')
			)}
		</div>

		<div class="mt-5">
			<h3 class="mb-2 ueberschrift-klein">Monate {z.jahr}</h3>
			<MonatsDiagramm
				werte={data.monatsWerte}
				jahr={z.jahr}
				markiert={z.art === 'jahr' ? [] : z.monate}
				monatsLink={(m) => zeitraumLink('monat', `${z.jahr}-${m}`)}
			/>
		</div>
	</section>

	<!-- 6. Zuletzt bearbeitet -->
	{#if data.zuletzt.length}
		<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
			<h2 class="ueberschrift-abschnitt">Zuletzt bearbeitet</h2>
			<ul class="mt-2 divide-y divide-stone-100 text-sm">
				{#each data.zuletzt as e (e.href)}
					<li>
						<a href={e.href} class="flex items-baseline gap-3 py-2 hover:bg-stone-50">
							<span class="w-16 shrink-0 text-xs text-stone-500">{ZULETZT_ART[e.art]}</span>
							<span class="min-w-0 flex-1 truncate"
								><span class="font-medium text-teal-800">{e.titel}</span>{#if e.zusatz}<span
										class="ml-1.5 text-stone-500">· {e.zusatz}</span
									>{/if}</span
							>
							<span class="shrink-0 text-xs text-stone-500 tabular-nums">{wann(e.geaendertAm)}</span
							>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</main>
