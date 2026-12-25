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
				<button class="knopf-gefahr">Löschen</button>
			</form>
		{/if}
	{/snippet}
</Kopfzeile>

<nav class="reiterleiste" aria-label="Bereiche">
	{#each tabs as [wert, label] (wert)}
		<a
			href={tabLink(wert)}
			data-sveltekit-replacestate
			class="reiter"
			aria-current={data.tab === wert ? 'page' : undefined}
			>{label}{#if wert === 'notizen' && m.notizen}<span class="ml-1 text-klein text-leise"
					>{data.notizen.length}</span
				>{/if}{#if wert === 'todos'}<span class="text-klein tabular-nums">{offeneTodos}</span
				>{/if}</a
		>
	{/each}
</nav>

<main class="mit-rand">
	<div class="min-w-0 space-y-4 p-3 md:px-6 md:py-4">
		{#if data.kunde.archiviertAm}<p class="rounded bg-klaeren-hell p-3 text-sm text-klaeren">
				Dieser Kunde ist archiviert und erscheint nicht in Auswahllisten.
			</p>{/if}
		{#if form && 'loeschFehler' in form}<p class="rounded bg-rot-hell p-3 text-sm text-rot">
				{form.loeschFehler}
			</p>{/if}
		{#if data.tab === 'notizen' && (m.notizen || m.vereinbarungen)}
			<!-- Wenn eine Vereinbarung bearbeitet wird, hat deren Speichern Vorrang. -->
			<div
				class="min-w-0 space-y-6 {m.vereinbarungen && m.notizen
					? '[&:has(>section:first-child_.knopf-primaer)>section:last-child_.knopf-primaer]:knopf-sekundaer'
					: !m.notizen
						? '[&:not(:has(.knopf-primaer))>section>div:first-child>button]:knopf-primaer'
						: ''}"
			>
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
		{:else if data.tab === 'todos' && m.todos}
			<div class="min-w-0 space-y-4">
				{#if m.zeiten && data.kontingent}
					<section class="blatt p-4 md:p-6">
						<h2 class="text-sm font-semibold text-leise">Zeit im aktuellen Abrechnungszeitraum</h2>
						<KontingentAnzeige stand={data.kontingent} />
					</section>
				{/if}
				<TodoListe todos={data.todos} fehler={todoFehler} />
			</div>
		{:else if data.tab === 'rechnungen'}
			<section class="min-w-0">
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
						<button class="knopf-primaer">+ Rechnung erstellen</button>
					</form>
				</div>
				<div class="mt-2 hidden overflow-x-auto blatt lg:block">
					<table class="kontotabelle">
						<thead
							><tr
								><th>Rechnung</th><th>Datum</th><th>Status</th><th class="text-right">Betrag</th><th
									class="text-right">Offen</th
								></tr
							></thead
						>
						<tbody
							>{#each data.rechnungsliste as r (r.id)}
								<tr class="relative hover:bg-flaeche-2"
									><td
										><a
											class="font-semibold after:absolute after:inset-0 hover:underline"
											href={resolve(`rechnungen/${r.id}`)}>{r.nummer ?? 'Entwurf'}</a
										></td
									>
									<td>{formatDatum(r.rechnungsdatum)}</td>
									<td
										><StatusBadge status={r.status} ueberfaellig={r.ueberfaellig} typ={r.typ} /></td
									>
									<td class="text-right whitespace-nowrap">{formatEuro(r.summeBruttoCent)}</td>
									<td class="text-right whitespace-nowrap {r.ueberfaellig ? 'text-rot' : ''}"
										>{r.offenCent ? formatEuro(r.offenCent) : '–'}</td
									></tr
								>
							{:else}<tr><td colspan="5" class="text-leise">Noch keine Rechnungen.</td></tr
								>{/each}</tbody
						>
					</table>
				</div>
				<ul class="mt-3 divide-y divide-linie blatt px-3 text-sm lg:hidden">
					{#each data.rechnungsliste as r (r.id)}
						<li>
							<a
								href={resolve(`rechnungen/${r.id}`)}
								class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 hover:bg-flaeche-2"
							>
								<span class="w-20 font-medium tabular-nums">{r.nummer ?? 'Entwurf'}</span>
								<StatusBadge status={r.status} ueberfaellig={r.ueberfaellig} typ={r.typ} />
								<span class="text-leise tabular-nums">{formatDatum(r.rechnungsdatum)}</span>
								<span class="ml-auto tabular-nums">{formatEuro(r.summeBruttoCent)}</span>
								{#if r.offenCent}<span class="text-klein text-klaeren tabular-nums"
										>offen {formatEuro(r.offenCent)}</span
									>{/if}
							</a>
						</li>
					{:else}
						<li class="py-3 text-leise">Noch keine Rechnungen.</li>
					{/each}
				</ul>
			</section>
		{:else if data.tab === 'angebote' && m.angebote}
			<section class="min-w-0">
				<div class="flex flex-wrap items-center gap-3">
					<h2 class="flex-1 ueberschrift-abschnitt">Angebote</h2>
					<form method="POST" action="/angebote?/neu">
						<input type="hidden" name="kundeId" value={data.kunde.id} />
						<button class="knopf-primaer">+ Angebot erstellen</button>
					</form>
				</div>
				<div class="mt-2 hidden overflow-x-auto blatt lg:block">
					<table class="kontotabelle">
						<thead
							><tr
								><th>Angebot</th><th>Datum</th><th>Status</th><th>Rechnung</th><th
									class="text-right">Betrag</th
								></tr
							></thead
						>
						<tbody
							>{#each data.angebotsliste as a (a.id)}
								<tr class="relative hover:bg-flaeche-2"
									><td
										><a
											class="font-semibold after:absolute after:inset-0 hover:underline"
											href={resolve(`angebote/${a.id}`)}>{a.nummer ?? 'Entwurf'}</a
										></td
									>
									<td>{formatDatum(a.angebotsdatum)}</td>
									<td><AngebotStatus status={a.anzeigeStatus} /></td><td
										>{a.rechnungNummer ?? '–'}</td
									>
									<td class="text-right whitespace-nowrap">{formatEuro(a.summeBruttoCent)}</td>
								</tr>
							{:else}<tr><td colspan="5" class="text-leise">Noch keine Angebote.</td></tr
								>{/each}</tbody
						>
					</table>
				</div>
				<ul class="mt-3 divide-y divide-linie blatt px-3 text-sm lg:hidden">
					{#each data.angebotsliste as a (a.id)}
						<li>
							<a
								href={resolve(`angebote/${a.id}`)}
								class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 hover:bg-flaeche-2"
							>
								<span class="w-20 font-medium tabular-nums">{a.nummer ?? 'Entwurf'}</span>
								<AngebotStatus status={a.anzeigeStatus} />
								<span class="text-leise tabular-nums">{formatDatum(a.angebotsdatum)}</span>
								{#if a.rechnungNummer}<span class="text-klein text-leise"
										>Rechnung {a.rechnungNummer}</span
									>{/if}
								<span class="ml-auto tabular-nums">{formatEuro(a.summeBruttoCent)}</span>
							</a>
						</li>
					{:else}
						<li class="py-3 text-leise">Noch keine Angebote.</li>
					{/each}
				</ul>
			</section>
		{:else if data.tab === 'zeiten' && m.zeiten}
			<div class="min-w-0 space-y-4">
				{#if data.kontingent}
					<section class="blatt p-4 md:p-6">
						<h2 class="text-sm font-semibold text-leise">
							Aktueller Abrechnungszeitraum{#if !data.kontingent.gewerblich}<span
									class="ml-2 font-normal text-klaeren">nicht gewerblich</span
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
	</div>
	<aside class="rand-karte space-y-4 divide-y divide-linie text-sm wrap-anywhere">
		<section class="pb-4">
			<h2 class="ueberschrift-teil">{kundenName(data.kunde)}</h2>
			{#if data.kunde.namenszusatz}<p>{data.kunde.namenszusatz}</p>{/if}
			<p class="text-leise">Kunden-Nr. {data.kunde.nummer}</p>
			{#if data.kunde.strasse || data.kunde.ort || data.kunde.plz}<p class="mt-2">
					{data.kunde.strasse}<br />{data.kunde.plz}
					{data.kunde.ort}
				</p>{/if}
			{#if data.kunde.email}<p class="mt-2">{data.kunde.email}</p>{/if}
			{#if data.kunde.telefon}<p>Telefon {data.kunde.telefon}</p>{/if}
			{#if data.kunde.mobil}<p>Mobil {data.kunde.mobil}</p>{/if}
		</section>
		<div class="space-y-1 tabular-nums">
			<a
				class="flex justify-between hover:underline"
				href={tabLink('rechnungen')}
				data-sveltekit-replacestate>Rechnungen <span>{data.rechnungen}</span></a
			>
			{#if m.todos}<a
					class="flex justify-between hover:underline"
					href={tabLink('todos')}
					data-sveltekit-replacestate>Offene To-dos <span>{offeneTodos}</span></a
				>{/if}
			{#if m.notizen}<a
					class="flex justify-between hover:underline"
					href={tabLink('notizen')}
					data-sveltekit-replacestate>Notizen <span>{data.notizen.length}</span></a
				>{/if}
		</div>
	</aside>
</main>
