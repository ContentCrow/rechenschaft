<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import KundenAuswahl from '#lib/components/KundenAuswahl.svelte';
	import NotizVerlauf from '#lib/components/NotizVerlauf.svelte';
	import VereinbarungenListe from '#lib/components/VereinbarungenListe.svelte';
	import { formatDatum } from '#lib/domain/datum.js';
	import { formatEuro } from '#lib/domain/geld.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const notizFehler = $derived(
		form && 'bereich' in form && form.bereich === 'notiz' && 'fehler' in form
			? { notizId: Number(form.notizId ?? 0), text: String(form.fehler) }
			: null
	);
	const vereinbarungFehler = $derived(
		form && 'bereich' in form && form.bereich === 'vereinbarung' && 'fehler' in form
			? (form.fehler as Record<string, string>)
			: null
	);
	const filtern = (id: number | null) =>
		goto(id ? resolve(`notizen?kunde=${id}`) : resolve('/notizen'), {
			replace: true,
			reset: false
		});
</script>

<svelte:head><title>Notizen & Vereinbarungen · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Notizen & Vereinbarungen" kurz="Notizen" />

<main
	class="mx-auto max-w-4xl space-y-6 p-3 md:p-6 [&_li[id^=notiz-]_form_.knopf-primaer]:knopf-sekundaer"
>
	<div class="flex flex-wrap items-center gap-3 blatt p-4 text-sm">
		<div class="w-full sm:w-80">
			{#key data.kundeId}
				<KundenAuswahl
					klasse="feld pr-9"
					kunden={data.kunden}
					wert={data.kundeId}
					beschriftung="Nach Kunde filtern"
					beiWahl={filtern}
				/>
			{/key}
		</div>
		{#if data.kundeId}
			<a href={resolve(`kunden/${data.kundeId}`)} class="knopf-sekundaer">Zum Kunden</a>
			{#if page.data.module?.todos}<a
					href={resolve(`todos?kunde=${data.kundeId}`)}
					class="knopf-sekundaer">To-dos</a
				>{/if}
		{:else}
			<span class="text-leise">Kunde wählen, um Vereinbarungen anzulegen oder zu ändern.</span>
		{/if}
	</div>

	{#if !page.data.module?.vereinbarungen}
		<!-- Vereinbarungen ausgeblendet -->
	{:else if data.kundeId}
		<VereinbarungenListe
			primaer={!page.data.module?.notizen}
			liste={data.vereinbarungen}
			kontakte={data.kontakte}
			fehler={vereinbarungFehler}
			kundeId={data.kundeId}
		/>
	{:else}
		<section class="blatt p-4 md:p-6">
			<h2 class="ueberschrift-abschnitt">Gültige Vereinbarungen</h2>
			{#if data.gueltigeVereinbarungen.length}
				<ul class="mt-3 divide-y divide-linie text-sm">
					{#each data.gueltigeVereinbarungen as v (v.id)}
						<li class="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
							<a
								href={resolve(`notizen?kunde=${v.kundeId}`)}
								class="font-semibold text-teal-700 hover:underline">{v.kundeName}</a
							>
							<span class="text-leise">
								{[
									v.stundensatzCent !== null ? `${formatEuro(v.stundensatzCent)}/Std.` : '',
									v.empfaengerName ? `Rechnung an ${v.empfaengerName}` : '',
									v.rhythmusTitel,
									v.umfang
								]
									.filter(Boolean)
									.join(' · ')}
							</span>
							<span class="ml-auto text-klein text-leise">seit {formatDatum(v.gueltigAb)}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-2 text-sm text-leise">Keine gültigen Vereinbarungen.</p>
			{/if}
		</section>
	{/if}

	{#if page.data.module?.notizen}
		<NotizVerlauf
			notizen={data.notizen}
			todos={data.todos}
			kundeId={data.kundeId}
			kunden={data.kunden}
			fehler={notizFehler}
		/>
	{/if}
</main>
