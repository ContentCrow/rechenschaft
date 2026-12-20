<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { aktion } from '#lib/aktion.js';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import { formatDatum } from '#lib/domain/datum.js';
	import { formatEuro } from '#lib/domain/geld.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const karte = 'rounded-lg bg-white p-4 shadow-sm md:p-6';

	// Zu Privatentnahmen, Einlagen und Darlehensraten gibt es oft nur den Kontoauszug
	const fehlend = $derived(data.fehlend.filter((p) => p.typ !== 'finanzierung'));
	const ohneEigenenBeleg = $derived(data.fehlend.filter((p) => p.typ === 'finanzierung'));
	const erzeugbar = $derived(fehlend.filter((p) => p.erzeugbar).length);
	const belege = $derived(data.vorgaenge - fehlend.length);
	const zuKlaeren = $derived([...data.warnungen, ...data.hinweise]);

	let erzeugt = $state(false);
	let geladen = $state<string | null>(null);
	const ziel = (p: { typ: string; id: number }) =>
		p.typ === 'rechnung'
			? resolve(`rechnungen/${p.id}`)
			: p.typ === 'ausgabe'
				? resolve(`ausgaben/${p.id}`)
				: p.typ === 'anlage'
					? resolve(`anlagen/${p.id}`)
					: resolve(`finanzierungen/${p.id}`);
	const zahl = (n: number, ein: string, mehr: string) => `${n} ${n === 1 ? ein : mehr}`;
</script>

<svelte:head><title>Übergabe {data.jahr} · Rechenschaft</title></svelte:head>

{#snippet liste(posten: typeof data.fehlend)}
	<ul class="mt-3 divide-y divide-stone-100 text-sm">
		{#each posten as p (`${p.typ}${p.id}`)}
			<li class="flex items-baseline gap-3 py-2">
				<a href={ziel(p)} class="min-w-0 flex-1 hover:underline">
					<span class="block truncate font-medium">{p.bereich} {p.nr} · {p.text}</span>
					<span class="text-hinweis">
						{formatDatum(p.datum)} · {p.grund}{p.gebucht ? '' : ` · in ${data.jahr} nicht gebucht`}
					</span>
				</a>
				<span class="whitespace-nowrap tabular-nums">{formatEuro(p.betragCent)}</span>
			</li>
		{/each}
	</ul>
{/snippet}

<Kopfzeile
	titel="Übergabe an die Steuerberatung"
	kurz="Übergabe"
	zurueck={resolve(`euer?jahr=${data.jahr}`)}
>
	{#snippet aktionen()}
		<label class="flex items-center gap-2 text-sm text-stone-600"
			>Berichtsjahr<select
				class="rounded-md border-stone-300 text-sm"
				value={data.jahr}
				onchange={(ev) => {
					geladen = null;
					goto(resolve(`euer/steuerberatung?jahr=${ev.currentTarget.value}`));
				}}
			>
				{#each data.jahre.includes(data.jahr) ? data.jahre : [data.jahr, ...data.jahre] as j (j)}<option
						value={j}>{j}</option
					>{/each}
			</select></label
		>
	{/snippet}
</Kopfzeile>

<main class="mx-auto max-w-3xl space-y-6 p-3 md:p-6">
	<section class={karte}>
		<h2 class="ueberschrift-abschnitt">
			Umfang {data.jahr}
			<InfoTipp
				text="Gebucht wird nach dem Zahlungsdatum. Eine Rechnung aus dem Dezember, die im Januar bezahlt wurde, liegt deshalb in beiden Jahren – gebucht ist sie nur im Jahr der Zahlung."
			/>
		</h2>
		<p class="mt-2 text-sm text-stone-800 tabular-nums">
			{zahl(data.buchungen, 'Buchung', 'Buchungen')} · {zahl(
				belege,
				'Vorgang mit Beleg',
				'Vorgänge mit Beleg'
			)} ·
			{#if fehlend.length}<span class="font-medium text-amber-800"
					>⚠ {zahl(fehlend.length, 'Beleg fehlt', 'Belege fehlen')}</span
				>{:else}<span class="text-teal-800">✓ alle Belege vorhanden</span>{/if}
		</p>
	</section>

	{#if fehlend.length}
		<section class={karte}>
			<h2 class="ueberschrift-abschnitt">Fehlende Belege</h2>
			{@render liste(fehlend)}
			{#if erzeugbar}
				<form
					method="POST"
					action={aktion('pdfs')}
					use:enhance={() => {
						erzeugt = true;
						return async ({ update }) => {
							await update({ reset: false });
							erzeugt = false;
						};
					}}
					class="mt-4"
				>
					<button class="knopf-sekundaer" disabled={erzeugt}
						>{erzeugt
							? 'PDFs werden erzeugt …'
							: `${zahl(erzeugbar, 'Rechnungs-PDF', 'Rechnungs-PDFs')} jetzt erzeugen`}</button
					>
					<p class="mt-2 text-hinweis">
						Die PDFs werden archiviert. Danach lässt sich der Abschluss dieser Rechnungen nicht mehr
						zurücknehmen, nur noch stornieren.
					</p>
				</form>
			{/if}
		</section>
	{/if}
	{#if form && 'erzeugt' in form}
		{#if form.erzeugt}{#key form}<Hinweis
					text="{zahl(form.erzeugt, 'PDF', 'PDFs')} erzeugt und archiviert."
				/>{/key}{/if}
		{#if form.fehler?.length}<Hinweis
				art="fehler"
				text="Nicht erzeugt: {form.fehler.join(
					', '
				)}. Öffne die Rechnung und versuche es dort erneut."
			/>{/if}
	{/if}

	{#if ohneEigenenBeleg.length}
		<section class={karte}>
			<h2 class="ueberschrift-abschnitt">
				Finanzierungen ohne Beleg
				<InfoTipp
					text="Bei Privateinlagen und -entnahmen genügt oft der Kontoauszug. Zu Darlehen gehört der Vertrag. Im Zweifel die Kanzlei fragen."
				/>
			</h2>
			{@render liste(ohneEigenenBeleg)}
		</section>
	{/if}

	{#if zuKlaeren.length}
		<section class={karte}>
			<h2 class="ueberschrift-abschnitt">Mit der Kanzlei klären</h2>
			<ul class="mt-3 space-y-2 text-sm text-stone-800">
				{#each zuKlaeren as h, i (i)}<li class={h.startsWith('  ') ? 'pl-4 text-stone-600' : ''}>
						{h.trim()}
					</li>{/each}
			</ul>
		</section>
	{/if}

	<section class={karte}>
		<h2 class="ueberschrift-abschnitt">Herunterladen</h2>
		{#if data.einrichtungFehlt.length}
			<p class="mt-2 text-sm text-stone-800">
				Für den DATEV-Buchungsstapel fehlt noch: {data.einrichtungFehlt.join(', ')}. Die Belege
				kannst du schon herunterladen.
			</p>
		{/if}
		<div class="mt-4 flex flex-wrap gap-3">
			{#if data.einrichtungFehlt.length}
				<a href={resolve('/einstellungen/datev')} class="knopf-primaer">DATEV einrichten</a>
			{:else}
				<a
					href={resolve(`euer/datev?jahr=${data.jahr}`)}
					download
					class="knopf-primaer"
					onclick={() => (geladen = `DATEV_${data.jahr}.zip`)}
					>{fehlend.length
						? 'Trotzdem mit DATEV-Stapel herunterladen'
						: 'DATEV-Stapel mit Belegen (ZIP)'}</a
				>
			{/if}
			<a
				href={resolve(`euer/belege?jahr=${data.jahr}`)}
				download
				class="knopf-sekundaer"
				onclick={() => (geladen = `Belege_${data.jahr}.zip`)}>Nur Belege und EÜR (ZIP)</a
			>
		</div>
		{#if geladen}
			<p role="status" class="mt-4 rounded bg-teal-50 p-3 text-sm text-teal-900">
				{geladen}: {zahl(belege, 'Vorgang', 'Vorgänge')} mit Beleg{fehlend.length
					? `, ${zahl(fehlend.length, 'Beleg fehlt', 'Belege fehlen')} (im Verzeichnis vermerkt)`
					: ''}{zuKlaeren.length ? '. Offene Hinweise stehen oben' : ''}.
			</p>
		{/if}
		<p class="mt-4 text-sm text-stone-600">
			Das ZIP ist <strong>nicht verschlüsselt</strong> und enthält Namen, Beträge und Belege. Gib es nur
			über einen geschützten Weg weiter, etwa das Portal der Kanzlei.
		</p>
	</section>
</main>
