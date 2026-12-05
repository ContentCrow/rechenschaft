<script lang="ts">
	import { resolve } from '$app/paths';
	import { mitQuery } from '#lib/domain/query.js';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Blaettern from '#lib/components/Blaettern.svelte';
	import KundeFormular from '#lib/components/KundeFormular.svelte';
	import { kundenName } from '#lib/domain/kunde.js';
	import NotizVerlauf from '#lib/components/NotizVerlauf.svelte';
	import VereinbarungenListe from '#lib/components/VereinbarungenListe.svelte';
	import TodoListe from '#lib/components/TodoListe.svelte';
	import ZeitErfassung from '#lib/components/ZeitErfassung.svelte';
	import ZeitListe from '#lib/components/ZeitListe.svelte';
	import KontingentAnzeige from '#lib/components/KontingentAnzeige.svelte';
	import { page } from '$app/state';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import AngebotStatus from '#lib/components/AngebotStatus.svelte';
	import { formatDatum } from '#lib/domain/datum.js';
	import { formatEuro } from '#lib/domain/geld.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const fehlerWerte = $derived(form && 'werte' in form && !('bereich' in form) ? form : null);
	const m = $derived(page.data.module!);
	const tabs = $derived(
		(
			[
				['stammdaten', 'Stammdaten', true],
				['rechnungen', 'Rechnungen', true],
				['angebote', 'Angebote', m.angebote],
				[
					'notizen',
					m.notizen && m.vereinbarungen
						? 'Notizen & Vereinbarungen'
						: m.notizen
							? 'Notizen'
							: 'Vereinbarungen',
					m.notizen || m.vereinbarungen
				],
				['todos', 'To-dos', m.todos],
				['zeiten', 'Zeiten', m.zeiten]
			] as const
		).filter(([, , an]) => an)
	);
	const tabLink = (t: string) =>
		resolve(
			`kunden/${data.kunde.id}${mitQuery(page.url.search, {
				tab: t === 'stammdaten' ? null : t,
				reihenfolge: null
			})}`
		);
	const offeneTodos = $derived(data.todos.filter((t) => t.status !== 'erledigt').length);
	const notizFehler = $derived(
		form && 'bereich' in form && form.bereich === 'notiz' && 'fehler' in form
			? { notizId: Number(form.notizId ?? 0), text: String(form.fehler) }
			: null
	);
	const todoFehler = $derived(
		form && 'bereich' in form && form.bereich === 'todo' && 'fehler' in form
			? String(form.fehler)
			: null
	);
	const zeitFehler = $derived(
		form && 'bereich' in form && form.bereich === 'zeit' && 'fehler' in form
			? { zeitId: Number(form.zeitId ?? 0), text: String(form.fehler) }
			: null
	);
	const vereinbarungFehler = $derived(
		form && 'bereich' in form && form.bereich === 'vereinbarung' && 'fehler' in form
			? (form.fehler as Record<string, string>)
			: null
	);
</script>

<svelte:head><title>{kundenName(data.kunde)} · Rechenschaft</title></svelte:head>

<Kopfzeile
	titel="{data.kunde.nummer} · {kundenName(data.kunde)}"
	zurueck={resolve(`kunden${data.blaettern.query}`)}
>
	{#snippet aktionen()}
		<Blaettern n={data.blaettern} />
		<form method="POST" action={aktion('archivieren')} use:enhance>
			<button class="knopf-sekundaer">
				{data.kunde.archiviertAm ? 'Wiederherstellen' : 'Archivieren'}
			</button>
		</form>
		{#if data.rechnungen === 0}
			<form
				method="POST"
				action={aktion('loeschen')}
				use:enhance={mitBestaetigung('Kunden endgültig löschen?')}
			>
				<button
					class="rounded-full border border-red-300 px-4 py-2 text-sm text-red-700 hover:bg-red-50"
					>Löschen</button
				>
			</form>
		{/if}
	{/snippet}
</Kopfzeile>

<nav
	class="flex gap-1 overflow-x-auto border-b border-stone-200 bg-white px-6"
	aria-label="Bereiche"
>
	{#each tabs as [wert, label] (wert)}
		<a
			href={tabLink(wert)}
			data-sveltekit-replacestate
			class="border-b-2 px-3 py-3 text-sm whitespace-nowrap {data.tab === wert
				? 'border-teal-700 font-medium text-teal-800'
				: 'border-transparent text-stone-600 hover:text-stone-900'}"
			aria-current={data.tab === wert ? 'page' : undefined}
			>{label}{#if wert === 'notizen' && data.notizen.length}<span
					class="ml-1 text-xs text-stone-400">{data.notizen.length}</span
				>{/if}{#if wert === 'todos' && offeneTodos}<span
					class="ml-1 rounded-full bg-teal-700 px-1.5 text-xs text-white">{offeneTodos}</span
				>{/if}</a
		>
	{/each}
</nav>

<main class="space-y-4 p-3 md:p-6">
	{#if data.kunde.archiviertAm}<p
			class="mx-auto max-w-3xl rounded bg-amber-50 p-3 text-sm text-amber-800"
		>
			Dieser Kunde ist archiviert und erscheint nicht in Auswahllisten.
		</p>{/if}
	{#if form && 'loeschFehler' in form}<p
			class="mx-auto max-w-3xl rounded bg-red-50 p-3 text-sm text-red-700"
		>
			{form.loeschFehler}
		</p>{/if}
	{#if data.tab === 'notizen'}
		<div class="mx-auto max-w-4xl space-y-6">
			{#if m.vereinbarungen}
				<VereinbarungenListe
					liste={data.vereinbarungen}
					kontakte={data.kontakte}
					fehler={vereinbarungFehler}
				/>
			{/if}
			{#if m.notizen}
				<NotizVerlauf
					notizen={data.notizen}
					todos={data.todos}
					kundeId={data.kunde.id}
					fehler={notizFehler}
				/>
			{/if}
		</div>
	{:else if data.tab === 'todos'}
		<div class="mx-auto max-w-4xl space-y-4">
			{#if data.kontingent}
				<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
					<h2 class="text-sm font-semibold text-stone-600">
						Zeit im aktuellen Abrechnungszeitraum
					</h2>
					<KontingentAnzeige stand={data.kontingent} />
				</section>
			{/if}
			<TodoListe todos={data.todos} fehler={todoFehler} />
		</div>
	{:else if data.tab === 'rechnungen'}
		<section class="mx-auto max-w-4xl rounded-lg bg-white p-4 shadow-sm md:p-6">
			<div class="flex flex-wrap items-center gap-3">
				<h2 class="flex-1 ueberschrift-abschnitt">
					Rechnungen
					{#if data.rechnungsliste.length}<InfoTipp
							text="Summe ohne Entwürfe/Stornos: {formatEuro(
								data.rechnungsliste
									.filter(
										(r) =>
											r.typ === 'rechnung' && r.status !== 'entwurf' && r.status !== 'storniert'
									)
									.reduce((s, r) => s + r.summeBruttoCent, 0)
							)}"
						/>{/if}
				</h2>
				<form method="POST" action={aktion('rechnungNeu')}>
					<button class="knopf-primaer">+ Rechnung für diesen Kunden</button>
				</form>
			</div>
			<ul class="mt-3 divide-y divide-stone-100 text-sm">
				{#each data.rechnungsliste as r (r.id)}
					<li>
						<a
							href={resolve(`rechnungen/${r.id}`)}
							class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 hover:bg-stone-50"
						>
							<span class="w-20 font-medium tabular-nums">{r.nummer ?? 'Entwurf'}</span>
							<StatusBadge status={r.status} ueberfaellig={r.ueberfaellig} typ={r.typ} />
							<span class="text-stone-500 tabular-nums">{formatDatum(r.rechnungsdatum)}</span>
							<span class="ml-auto tabular-nums">{formatEuro(r.summeBruttoCent)}</span>
							{#if r.offenCent}<span class="text-xs text-amber-800 tabular-nums"
									>offen {formatEuro(r.offenCent)}</span
								>{/if}
						</a>
					</li>
				{:else}
					<li class="py-3 text-stone-500">Noch keine Rechnungen.</li>
				{/each}
			</ul>
		</section>
	{:else if data.tab === 'angebote'}
		<section class="mx-auto max-w-4xl rounded-lg bg-white p-4 shadow-sm md:p-6">
			<div class="flex flex-wrap items-center gap-3">
				<h2 class="flex-1 ueberschrift-abschnitt">Angebote</h2>
				<form method="POST" action="/angebote?/neu">
					<input type="hidden" name="kundeId" value={data.kunde.id} />
					<button class="knopf-primaer">+ Angebot für diesen Kunden</button>
				</form>
			</div>
			<ul class="mt-3 divide-y divide-stone-100 text-sm">
				{#each data.angebotsliste as a (a.id)}
					<li>
						<a
							href={resolve(`angebote/${a.id}`)}
							class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 hover:bg-stone-50"
						>
							<span class="w-20 font-medium tabular-nums">{a.nummer ?? 'Entwurf'}</span>
							<AngebotStatus status={a.anzeigeStatus} />
							<span class="text-stone-500 tabular-nums">{formatDatum(a.angebotsdatum)}</span>
							{#if a.rechnungNummer}<span class="text-xs text-stone-500"
									>→ Rechnung {a.rechnungNummer}</span
								>{/if}
							<span class="ml-auto tabular-nums">{formatEuro(a.summeBruttoCent)}</span>
						</a>
					</li>
				{:else}
					<li class="py-3 text-stone-500">Noch keine Angebote.</li>
				{/each}
			</ul>
		</section>
	{:else if data.tab === 'zeiten'}
		<div class="mx-auto max-w-4xl space-y-4">
			{#if data.kontingent}
				<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
					<h2 class="text-sm font-semibold text-stone-600">
						Aktueller Abrechnungszeitraum{#if !data.kontingent.gewerblich}<span
								class="ml-2 font-normal text-amber-800">nicht gewerblich</span
							>{/if}
					</h2>
					<KontingentAnzeige stand={data.kontingent} />
				</section>
			{/if}
			<ZeitErfassung
				kundeId={data.kunde.id}
				fehler={zeitFehler && zeitFehler.zeitId === 0 ? zeitFehler.text : null}
			/>
			<ZeitListe zeiten={data.zeiten} mitKunde={false} fehler={zeitFehler} />
		</div>
	{:else}
		{#key form}
			<KundeFormular
				gespeichert={Boolean(form && 'gespeichert' in form)}
				werte={fehlerWerte?.werte ?? data.kunde}
				fehler={fehlerWerte?.fehler}
				zahlungsbedingungen={data.zahlungsbedingungen}
			/>
		{/key}
	{/if}
</main>
