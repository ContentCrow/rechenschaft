<script lang="ts">
	import Status from '#lib/components/Status.svelte';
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
	import { goto, invalidateAll } from '$app/navigation';
	import { formatDatum, heuteIso } from '#lib/domain/datum.js';
	import { formatEuro } from '#lib/domain/geld.js';
	import { formatDauer } from '#lib/domain/zeit.js';
	import { TODO_FARBEN, farbeVon } from '#lib/domain/todoFarben.js';
	import type { ResolvedPathname } from '$app/types';
	import { mitQuery } from '#lib/domain/query.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let jetzt = $state(new Date());
	const heute = $derived(heuteIso(jetzt));
	/** Bleibt das Fenster über Nacht offen, stimmen Datum und Fälligkeiten beim nächsten Blick wieder */
	function tagPruefen() {
		const neuerTag = heuteIso() !== heute;
		jetzt = new Date();
		if (neuerTag) invalidateAll();
	}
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

	const datum = $derived(jetzt.toLocaleDateString('de-DE', { dateStyle: 'full' }));
	const grenze = $derived(
		k.ku?.stufe === 'rot'
			? 'Grenze überschritten – bitte prüfen'
			: k.ku?.stufe === 'gelb'
				? 'Grenze im Blick behalten'
				: 'Im Rahmen'
	);
	const sicherung = $derived(data.sicherung);
	const stand = $derived(
		sicherung?.zuletzt ? wann(sicherung.zuletzt) : sicherung?.ziele ? 'Noch nie' : 'Einrichten'
	);
	const rolle = (stufe: string) =>
		stufe === 'rot' ? 'text-rot' : stufe === 'gelb' ? 'text-klaeren' : 'text-stein-text';

	const aufgaben = $derived.by(() => {
		const liste: {
			titel: string;
			hinweis: string;
			ziel: ResolvedPathname;
			knopf: string;
			anzahl?: number;
			wert?: string;
			farbe?: string;
		}[] = [];
		if (k.ueberfaellig)
			liste.push({
				titel: 'Überfällige Rechnungen',
				hinweis: 'Zahlungsfrist verstrichen',
				anzahl: k.ueberfaellig,
				wert: formatEuro(k.ueberfaelligCent),
				farbe: 'text-rot',
				ziel: resolve('/rechnungen?status=ueberfaellig'),
				knopf: 'Rechnungen prüfen'
			});
		if (sicherung && sicherung.farbe !== 'gruen')
			liste.push({
				titel: 'Datensicherung',
				hinweis: sicherung.text,
				farbe: rolle(sicherung.farbe),
				ziel: resolve('/einstellungen/datensicherung'),
				knopf: sicherung.ziele ? 'Sicherung prüfen' : 'Ziel einrichten'
			});
		if (k.ku && k.ku.stufe !== 'gruen')
			liste.push({
				titel: 'Kleinunternehmergrenze',
				hinweis: grenze,
				farbe: rolle(k.ku.stufe),
				ziel: resolve('/euer'),
				knopf: 'EÜR prüfen'
			});
		if (m.todos && data.todosFaellig)
			liste.push({
				titel: 'Fällige To-dos',
				hinweis: !data.todosUeberfaellig
					? 'Heute fällig'
					: data.todosUeberfaellig === data.todosFaellig
						? 'Überfällig'
						: 'Davon ' + data.todosUeberfaellig + ' überfällig',
				farbe: data.todosUeberfaellig ? 'text-rot' : 'text-klaeren',
				anzahl: data.todosFaellig,
				ziel: resolve('/todos'),
				knopf: 'To-dos ansehen'
			});
		if (m.angebote && k.angeboteAbgelaufen)
			liste.push({
				titel: 'Abgelaufene Angebote',
				hinweis: 'Gültigkeitsfrist verstrichen',
				farbe: 'text-klaeren',
				anzahl: k.angeboteAbgelaufen,
				ziel: resolve('/angebote?status=abgelaufen'),
				knopf: 'Angebote prüfen'
			});
		// Der Filter „Offen“ umfasst auch überfällige Rechnungen.
		if (k.offenAnzahl > k.ueberfaellig)
			liste.push({
				titel: 'Offene Rechnungen',
				hinweis: k.ueberfaellig ? 'Davon ' + k.ueberfaellig + ' überfällig' : 'Keine überfällig',
				anzahl: k.offenAnzahl,
				wert: formatEuro(k.offenCent),
				ziel: resolve('/rechnungen?status=offen'),
				knopf: 'Posten ansehen'
			});
		if (m.angebote && k.angeboteOffenAnzahl)
			liste.push({
				titel: 'Offene Angebote',
				hinweis: 'Antwort ausstehend',
				anzahl: k.angeboteOffenAnzahl,
				wert: formatEuro(k.angeboteOffenCent),
				ziel: resolve('/angebote?status=offen'),
				knopf: 'Angebote ansehen'
			});
		return liste;
	});
</script>

<svelte:window onfocus={tagPruefen} />
<svelte:head><title>Übersicht · Rechenschaft</title></svelte:head>

{#snippet kachel(titel: string, wert: string, zusatz: string, href: ResolvedPathname)}
	<a {href} class="block min-w-0 rounded-md bg-flaeche-2 p-3 hover:bg-teal-50">
		<span class="block text-klein text-leise">{titel}</span>
		<span class="mt-1 block text-lg font-semibold wrap-anywhere tabular-nums">{wert}</span>
		{#if zusatz}<span class="mt-0.5 block text-klein text-leise">{zusatz}</span>{/if}
	</a>
{/snippet}

<Kopfzeile titel="Übersicht">
	{#snippet aktionen()}<span class="text-sm text-leise max-xl:hidden">{datum}</span>
		<a href={resolve('/ausgaben/neu')} class="knopf-sekundaer"
			><Icon name="plus" klasse="size-4" /><span>Ausgabe erfassen</span></a
		>
		<form method="POST" action="{resolve('/rechnungen')}?/neu">
			<button class={aufgaben.length ? 'knopf-sekundaer' : 'knopf-primaer'}
				><Icon name="plus" klasse="size-4" /><span>Rechnung erstellen</span></button
			>
		</form>
	{/snippet}
</Kopfzeile>
<main class="grid grid-cols-1 gap-6 p-3 md:px-6 md:py-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
	<div class="min-w-0 space-y-6">
		{#if page.url.searchParams.has('importiert')}
			<p class="rounded-lg bg-stein p-4 text-sm text-stein-text">
				✓ Der Rechenschaft-Export wurde vollständig eingespielt – Daten, Einstellungen und Belege
				sind da.
			</p>
		{/if}

		<section aria-labelledby="aufgaben">
			<h2 id="aufgaben" class="mb-2 ueberschrift-teil">Zu erledigen</h2>
			<ul class="divide-y divide-linie blatt text-sm">
				{#each aufgaben as a, i (a.titel)}
					<li
						class="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-4 py-3 first:rounded-t-lg last:rounded-b-lg lg:grid-cols-[2rem_minmax(0,1fr)_auto_11rem] {i ===
						0
							? 'bg-teal-50 shadow-[inset_3px_0_var(--color-teal-700)]'
							: ''}"
					>
						<span
							class="flex justify-center text-lg font-semibold tabular-nums {i === 0
								? 'text-teal-800'
								: ''}"
							>{#if a.anzahl}{a.anzahl}{:else}<Icon
									name="uhr"
									klasse="size-5 text-leise"
								/>{/if}</span
						>
						<div class="wrap-anywhere">
							<h3 class="font-semibold">{a.titel}</h3>
							<p class="text-klein {a.farbe ?? 'text-leise'}">{a.hinweis}</p>
						</div>
						<span
							class="text-right whitespace-nowrap tabular-nums max-lg:col-start-2 max-lg:text-left"
							>{a.wert ?? ''}</span
						>
						<a
							href={a.ziel}
							class="max-lg:col-start-2 max-lg:mt-1 max-lg:justify-self-start {i === 0
								? 'knopf-primaer'
								: 'knopf-sekundaer'}">{a.knopf}</a
						>
					</li>
				{:else}<li class="px-4 py-3 text-leise">Hier steht gerade nichts an.</li>{/each}
			</ul>
		</section>

		<section class="blatt p-4 md:p-6">
			<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
				<h2 class="ueberschrift-teil">
					Kennzahlen
					<InfoTipp
						text="Nach Zahlungsdatum wie in der EÜR: Einnahmen = Zahlungseingänge, Ausgaben inkl. Vorsteuer und Abschreibungen. Abschreibungen sind monatsgenau verteilt; über ein ganzes Jahr ergeben die Werte exakt die EÜR."
					/>
				</h2>
				<nav class="umschalter" aria-label="Zeitraum">
					{#each ARTEN as a (a.wert)}
						<a
							href={zeitraumLink(a.wert, null)}
							data-sveltekit-reset="false"
							aria-current={z.art === a.wert ? 'true' : undefined}>{a.label}</a
						>
					{/each}
				</nav>
				<div class="flex items-center gap-1">
					<a
						href={zeitraumLink(z.art, z.zurueck)}
						data-sveltekit-reset="false"
						class="knopf-symbol size-9"
						aria-label="Vorheriger Zeitraum"><Icon name="zurueck" /></a
					>
					<span class="min-w-32 text-center text-sm font-medium tabular-nums"
						>{z.titel}{#if z.laeuft}<span class="text-hinweis font-normal">&nbsp;· bis heute</span
							>{/if}</span
					>
					{#if z.vor}
						<a
							href={zeitraumLink(z.art, z.vor)}
							data-sveltekit-reset="false"
							class="knopf-symbol size-9"
							aria-label="Nächster Zeitraum"><Icon name="weiter" /></a
						>
					{:else}
						<span class="p-1.5 text-linie-stark" aria-hidden="true"><Icon name="weiter" /></span>
					{/if}
				</div>
				<label class="ml-auto flex items-center gap-2 text-sm text-leise"
					>Vergleich
					<select
						class="feld w-auto pr-9"
						value={z.vergleich}
						onchange={(e) =>
							goto(zeitraumLink(z.art, z.wert, e.currentTarget.value as Vergleich), {
								reset: false
							})}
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

		{#if m.zeiten}
			<ZeitErfassung sekundaer kunden={data.kunden} fehler={fehlerVon('zeit')} />
			{#if data.kontingentListe.length}
				<section class="blatt p-4 md:p-6">
					<div class="flex items-baseline justify-between gap-3">
						<h2 class="text-sm font-semibold text-leise">Zeitkontingente (aktueller Zeitraum)</h2>
						<a href={resolve('/zeiten')} class="text-sm text-teal-800 hover:underline"
							>Alle Zeiten</a
						>
					</div>
					<ul class="mt-2 grid gap-3 md:grid-cols-2">
						{#each data.kontingentListe as s (s.kundeId)}
							<li>
								<a
									href={resolve(`zeiten?kunde=${s.kundeId}`)}
									class="text-sm text-teal-800 hover:underline">{s.kundeName}</a
								>
								<KontingentAnzeige stand={s} />
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}

		{#if m.todos}
			<section class="blatt p-4 md:p-6">
				<div class="flex items-baseline justify-between gap-3">
					<h2 class="ueberschrift-teil">
						Offene To-dos <span class="text-sm font-normal text-leise">({data.todosGesamt})</span>
					</h2>
					<a href={resolve('/todos')} class="text-sm text-teal-800 hover:underline">Alle To-dos</a>
				</div>
				{#if fehlerVon('todo')}<p class="mt-2 text-sm text-rot">{fehlerVon('todo')}</p>{/if}
				<ul class="mt-3 divide-y divide-linie text-sm">
					{#each data.todos as t (t.id)}
						{@const f = farbeVon(t)}
						<li class="flex flex-wrap items-start gap-3 py-2">
							<form method="POST" action={aktion('todoVerschieben')} use:enhance class="pt-0.5">
								<input type="hidden" name="id" value={t.id} />
								<input type="hidden" name="status" value="erledigt" />
								<button
									class="flex size-5 items-center justify-center rounded border border-linie-stark bg-flaeche hover:border-teal-700"
									aria-label="{t.titel} erledigt"
								></button>
							</form>
							<div class="min-w-0 flex-1 basis-40 wrap-anywhere">
								<p class="font-medium">
									{#if f}<span
											class="mr-2 inline-block size-2 rounded-full {TODO_FARBEN[f].punkt}"
											title={TODO_FARBEN[f].titel}
										></span>{/if}{t.titel}{#if t.status === 'in_arbeit'}
										<Status text="In Arbeit" status={['laeuft', 'halbkreis']} />{/if}
								</p>
								<p class="flex flex-wrap gap-x-3 text-klein text-leise">
									{#if t.kundeName && t.kundeId}<a
											href={resolve(`kunden/${t.kundeId}?tab=todos`)}
											class="text-teal-800 hover:underline">{t.kundeName}</a
										>{/if}
									{#if m.zeiten && t.kundeId && data.kontingente[t.kundeId]?.kontingent}<KontingentAnzeige
											stand={data.kontingente[t.kundeId]}
											kompakt
										/>{/if}
								</p>
							</div>
							{#if t.faelligAm}<span
									class="text-klein whitespace-nowrap tabular-nums {t.faelligAm < heute
										? 'font-semibold text-rot'
										: 'text-leise'}"
									>{t.faelligAm < heute ? 'überfällig · ' : ''}{formatDatum(t.faelligAm)}</span
								>{/if}
						</li>
					{:else}
						<li class="py-2 text-leise">Nichts offen.</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if m.notizen}
			<NotizVerlauf
				sekundaer
				titel="Letzte Notizen"
				alleLink="/notizen"
				notizen={data.notizen}
				todos={data.alleTodosFuerNotizen}
				kunden={data.kunden}
				fehler={notizFehler}
			/>
		{/if}
	</div>
	<aside class="min-w-0 space-y-6 text-sm">
		<section>
			<h2 class="mb-2 ueberschrift-teil">Offenes in Zahlen</h2>
			<div class="space-y-2 blatt p-4 tabular-nums">
				<a
					href={resolve('/rechnungen?status=offen')}
					class="flex justify-between gap-2 hover:underline"
					><span>Rechnungen ({k.offenAnzahl})</span><strong class="whitespace-nowrap"
						>{formatEuro(k.offenCent)}</strong
					></a
				>
				{#if k.ueberfaellig}<a
						href={resolve('/rechnungen?status=ueberfaellig')}
						class="flex justify-between gap-2 text-rot hover:underline"
						><span>Davon überfällig ({k.ueberfaellig})</span><span class="whitespace-nowrap"
							>{formatEuro(k.ueberfaelligCent)}</span
						></a
					>
				{:else}<p class="text-hinweis">Keine Rechnung überfällig</p>{/if}
				{#if m.angebote}
					<a
						href={resolve('/angebote?status=offen')}
						class="flex justify-between gap-2 border-t border-linie pt-2 hover:underline"
						><span>Angebote ({k.angeboteOffenAnzahl})</span><strong class="whitespace-nowrap"
							>{formatEuro(k.angeboteOffenCent)}</strong
						></a
					>
					{#if k.angeboteAbgelaufen}<a
							href={resolve('/angebote?status=abgelaufen')}
							class="block text-klein text-klaeren hover:underline"
							>{k.angeboteAbgelaufen} abgelaufen</a
						>{/if}
				{/if}
			</div>
		</section>
		{#if k.ku}
			<section>
				<h2 class="mb-2 ueberschrift-teil">
					Kleinunternehmergrenze <InfoTipp
						text="Kleinunternehmergrenze nach meinem Stand (§ 19 UStG ab 2025): Vorjahresumsatz bis 25.000 €, im laufenden Jahr bis 100.000 €. Grundlage sind die Zahlungseingänge laut EÜR – im Zweifel mit der Steuerberatung klären."
					/>
				</h2>
				<a class="block blatt p-4 hover:border-teal-700" href={resolve('/euer')}>
					<span class="flex items-baseline justify-between gap-2"
						><span>Von 25.000 €</span><strong class="text-lg tabular-nums"
							>{Math.round(k.ku.anteilAnVorjahresgrenze * 100)} %</strong
						></span
					>
					<span class="text-klein {rolle(k.ku.stufe)}">{grenze}</span></a
				>
			</section>
		{/if}
		{#if m.zeiten}
			<section>
				<h2 class="mb-2 ueberschrift-teil">Zeit diesen Monat</h2>
				<a
					class="flex items-center justify-between gap-2 blatt p-4 hover:border-teal-700"
					href={resolve('/zeiten')}
					><span class="text-hinweis">Abgerechnet bzw. erfasst</span><strong
						class="whitespace-nowrap tabular-nums">{formatDauer(k.minutenMonat)} Std.</strong
					></a
				>
			</section>
		{/if}
		{#if sicherung}
			<section>
				<h2 class="mb-2 ueberschrift-teil">Datensicherung</h2>
				<a
					class="block blatt p-4 hover:border-teal-700"
					href={resolve('/einstellungen/datensicherung')}
					><span class="flex justify-between gap-2"
						><span>Letzte Sicherung</span><strong class="tabular-nums">{stand}</strong></span
					><span class="mt-1 block text-klein wrap-anywhere {rolle(sicherung.farbe)}"
						>{sicherung.text}</span
					></a
				>
			</section>
		{/if}
		{#if data.zuletzt.length}
			<section>
				<h2 class="mb-2 ueberschrift-teil">Zuletzt bearbeitet</h2>
				<ul class="blatt px-4 py-2">
					{#each data.zuletzt as e (e.href)}
						<li>
							<a href={e.href} class="flex items-baseline gap-2 py-1.5 hover:bg-flaeche-2">
								<span class="shrink-0 text-klein text-leise">{ZULETZT_ART[e.art]}</span>
								<span class="min-w-0 flex-1 truncate"
									><span class="font-medium text-teal-800">{e.titel}</span>{#if e.zusatz}<span
											class="ml-1.5 text-leise">· {e.zusatz}</span
										>{/if}</span
								>
								<span class="order-first shrink-0 text-klein text-leise tabular-nums"
									>{wann(e.geaendertAm)}</span
								>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</aside>
</main>
