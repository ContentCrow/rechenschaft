<script lang="ts">
	import { resolve } from '$app/paths';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import Icon from '#lib/components/Icon.svelte';
	import GlobaleSuche from '#lib/components/GlobaleSuche.svelte';
	import Glocke from '#lib/components/Glocke.svelte';
	import UpdateFrage from '#lib/components/UpdateFrage.svelte';
	import Bestaetigung from '#lib/components/Bestaetigung.svelte';
	import Wortmarke from '#lib/components/Wortmarke.svelte';
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { spieleTon, tonAn } from '#lib/benachrichtigungClient.js';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { setzeLayoutKontext } from '#lib/layoutKontext.js';
	import {
		beobachteSystem,
		leseThema,
		naechstesThema,
		setzeThema,
		THEMA_ICON,
		THEMA_TEXT,
		type Thema
	} from '#lib/thema.js';
	import type { ResolvedPathname } from '$app/types';
	import type { Modul } from '#lib/domain/module.js';
	import { ziehtDateien } from '#lib/domain/ablage.js';
	import { setzeKeks } from '#lib/keks.js';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	let suche: GlobaleSuche | undefined = $state();
	/** Mobil: Navigation als ausklappbare Leiste über dem Inhalt. */
	let menueOffen = $state(false);
	/** Desktop: Menü eingeklappt (nur Symbole mit Tooltip). */
	let schmal = $state(untrack(() => data.menueSchmal));
	function schmalUmschalten() {
		schmal = !schmal;
		setzeKeks('menue', schmal ? 'schmal' : 'breit');
	}

	let glockeOffen = $state(false);
	const ungelesen = $derived(data.benachrichtigungen?.ungelesen ?? 0);
	setzeLayoutKontext({
		menueOeffnen: () => (menueOffen = true),
		sucheOeffnen: () => suche?.oeffnen(),
		glockeOeffnen: () => (glockeOffen = true),
		get ungelesen() {
			return ungelesen;
		}
	});

	// Benachrichtigungen: jede Minute nachladen (nur sichtbarer Tab); bei neuen ggf. Ton und –
	// falls dieses Gerät kein Push-Abo hat, aber Meldungen erlaubt sind – Systemmeldung.
	let bisher: number | null = null;
	$effect(() => {
		const n = ungelesen;
		// Die Systemmeldung zeigt die Desktop-Hülle; hier nur der Ton, solange die App offen ist
		if (bisher !== null && n > bisher && tonAn()) spieleTon();
		bisher = n;
	});
	onMount(() => {
		const t = setInterval(() => {
			if (document.visibilityState === 'visible' && data.nutzer)
				invalidate('app:benachrichtigungen');
		}, 60_000);
		return () => clearInterval(t);
	});
	afterNavigate(() => (menueOffen = false));

	// Hell / Dunkel / Automatisch – je Gerät (Cookie), angewendet schon in app.html
	let thema = $state<Thema>('system');
	onMount(() => {
		thema = leseThema();
		return beobachteSystem();
	});
	function themaWechseln() {
		thema = naechstesThema(thema);
		setzeThema(thema);
	}

	interface Eintrag {
		/** Absoluter App-Pfad (gegen die Routen typgeprüft), wird mit page.url.pathname verglichen. */
		href: ResolvedPathname;
		label: string;
		icon: string;
		/** Nur sichtbar, wenn eine der Funktionen aktiv ist */
		module?: Modul[];
		auch?: string[];
	}
	/** Menü nach Arbeitsgebieten; die Übersicht steht ohne Gruppe davor, Einstellungen unten. */
	const alleGruppen: { titel: string; eintraege: Eintrag[] }[] = [
		{ titel: '', eintraege: [{ href: '/', label: 'Übersicht', icon: 'dashboard' }] },
		{
			titel: 'Verkauf',
			eintraege: [
				{ href: '/rechnungen', label: 'Rechnungen', icon: 'rechnung', auch: ['/angebote'] },
				{ href: '/kunden', label: 'Kunden', icon: 'kunden' },
				{ href: '/artikel', label: 'Artikel', icon: 'artikel', module: ['artikel'] }
			]
		},
		{
			titel: 'Organisation',
			eintraege: [
				{ href: '/zeiten', label: 'Zeiten', icon: 'uhr', module: ['zeiten'] },
				{ href: '/todos', label: 'To-dos', icon: 'todo', module: ['todos'] },
				{
					href: '/notizen',
					label: 'Notizen',
					icon: 'sprechblase',
					module: ['notizen', 'vereinbarungen']
				}
			]
		},
		{
			titel: 'Finanzen',
			eintraege: [
				{ href: '/ausgaben', label: 'Ausgaben', icon: 'ausgaben' },
				{
					href: '/finanzierungen',
					label: 'Finanzierungen',
					icon: 'finanzierung',
					module: ['finanzierungen', 'anlagen'],
					auch: ['/anlagen']
				},
				{ href: '/euer', label: 'EÜR', icon: 'euer' }
			]
		}
	];
	const gruppen = $derived(
		alleGruppen
			.map((g) => ({
				...g,
				eintraege: g.eintraege
					.filter((n) => !n.module || n.module.some((m) => data.module[m]))
					.map((n) =>
						// Finanzierungen aus, Anlagen an → direkt zu den Anlagen
						n.href === '/finanzierungen' && !data.module.finanzierungen
							? { ...n, href: '/anlagen' as const, label: 'Anlagen', icon: 'anlagen' }
							: n
					)
			}))
			.filter((g) => g.eintraege.length)
	);
	/** Unten in der Seitenleiste, mit der Rückmeldung an das Projekt (ADR 0010) */
	const unten: Eintrag[] = [
		{ href: '/einstellungen', label: 'Einstellungen', icon: 'einstellungen' },
		{ href: '/rueckmeldung', label: 'Rückmeldung', icon: 'kaefer' }
	];
	/** Im eingeklappten Menü ist nur Platz für „0.1“ */
	const kurzVersion = (v: string) => /^v?(\d+\.\d+)/.exec(v)?.[1] ?? 'dev';
	const aktiv = (n: { href: string; auch?: string[] }) =>
		n.href === '/'
			? page.url.pathname === '/'
			: [n.href, ...(n.auch ?? [])].some((h) => page.url.pathname.startsWith(h));
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<!-- Daneben abgelegte Dateien nicht im Browser öffnen (sonst wären Formulareingaben weg) -->
<svelte:window
	onkeydown={(e) => e.key === 'Escape' && menueOffen && (menueOffen = false)}
	ondragover={(e) => {
		if (!ziehtDateien(e) || e.defaultPrevented) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
	}}
	ondrop={(e) => ziehtDateien(e) && e.preventDefault()}
/>

<!-- Tooltip für das eingeklappte Menü (nur Desktop) -->
{#snippet tipp(text: string)}
	<span
		class="pointer-events-none fixed top-[anchor(center)] left-[anchor(right)] z-50 ml-3 hidden -translate-y-1/2 tooltip whitespace-nowrap [position-anchor:--tipp] md:group-hover:block md:group-focus-visible:block"
		role="tooltip">{text}</span
	>
{/snippet}

{#snippet eintrag(n: Eintrag)}
	{@const an = aktiv(n)}
	<a
		href={n.href}
		class="group relative flex min-h-[38px] items-center gap-3 rounded-md px-[11px] py-1.5 text-sm tipp-anker hover:bg-leiste-aktiv hover:text-white md:min-h-9 [@media(max-height:920px)]:md:min-h-8 {schmal
			? 'md:justify-center md:px-0'
			: ''} {an
			? 'bg-leiste-aktiv font-semibold text-white shadow-[inset_3px_0_var(--color-mint)]'
			: ''}"
		aria-current={an ? 'page' : undefined}
		aria-label={schmal ? n.label : undefined}
	>
		<Icon name={n.icon} klasse="size-[18px] shrink-0 {an ? 'text-mint' : ''}" />
		<span class={schmal ? 'md:hidden' : ''}>{n.label}</span>
		{#if schmal}{@render tipp(n.label)}{/if}
	</a>
{/snippet}

{#snippet glocke()}
	<Icon name="glocke" klasse="size-[18px]" />{#if ungelesen}<span
			class="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-mint px-1 text-center text-[11px] leading-4 font-bold text-leiste"
			>{ungelesen > 99 ? '99+' : ungelesen}</span
		>{/if}{#if schmal}{@render tipp('Benachrichtigungen')}{/if}
{/snippet}

{#if data.nutzer && !page.url.pathname.startsWith('/druck')}
	<a
		href="#inhalt"
		class="fixed -top-20 left-3 z-50 rounded-md bg-flaeche px-4 py-2 text-sm font-semibold text-teal-800 focus:top-3"
		>Zum Inhalt</a
	>
	<div class="flex min-h-screen bg-seite text-stone-900">
		{#if menueOffen}
			<button
				type="button"
				class="fixed inset-0 z-30 bg-black/40 md:hidden"
				aria-label="Menü schließen"
				onclick={() => (menueOffen = false)}
			></button>
		{/if}
		<!-- ab md feste Seitenleiste; darunter nur sichtbar, wenn über die Kopfzeile geöffnet -->
		<nav
			id="hauptmenue"
			class="immer-dunkel z-40 h-dvh w-64 shrink-0 flex-col bg-leiste text-leiste-text max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:shadow-xl md:sticky md:top-0 md:flex print:hidden {schmal
				? 'md:w-[72px]'
				: 'md:w-56'} {menueOffen ? 'flex' : 'hidden'}"
			aria-label="Hauptmenü"
		>
			<!-- gleiche Höhe wie die Kopfzeile (md:min-h-16), damit Name und Seitentitel auf einer Linie liegen -->
			<div
				class="flex h-16 shrink-0 items-center px-[19px] {schmal
					? 'md:justify-center md:px-0'
					: ''}"
			>
				<a href={resolve('/')} class="rounded-md text-xl text-white" title="Rechenschaft"
					><span class={schmal ? 'md:hidden' : ''}><Wortmarke /></span>{#if schmal}<span
							class="font-bold max-md:hidden">r</span
						>{/if}</a
				>
				<button
					type="button"
					class="ml-auto rounded-md p-1.5 hover:bg-leiste-aktiv hover:text-white md:hidden"
					aria-label="Menü schließen"
					onclick={() => (menueOffen = false)}><Icon name="schliessen" /></button
				>
			</div>
			<div class="shrink-0 space-y-1.5 px-2.5 pb-1.5">
				<div class="flex gap-1 max-md:hidden {schmal ? 'flex-col' : ''}">
					<button
						type="button"
						class="group relative flex min-h-9 flex-1 items-center gap-2.5 rounded-md border border-leiste-rand px-2.5 text-sm tipp-anker hover:border-leiste-leise hover:bg-leiste-aktiv hover:text-white {schmal
							? 'justify-center px-0'
							: ''}"
						aria-label="Suchen (Strg+K)"
						onclick={() => suche?.oeffnen()}
						><Icon name="suche" klasse="size-[18px]" />{#if schmal}{@render tipp(
								'Suchen (Strg+K)'
							)}{:else}Suchen<kbd class="ml-auto font-sans text-xs text-leiste-leise">Strg K</kbd
							>{/if}</button
					>
					<button
						type="button"
						class="group relative flex min-h-9 items-center justify-center rounded-md tipp-anker hover:bg-leiste-aktiv hover:text-white {schmal
							? ''
							: 'w-9'}"
						aria-label="Benachrichtigungen{ungelesen ? ` (${ungelesen} neu)` : ''}"
						onclick={() => (glockeOffen = true)}>{@render glocke()}</button
					>
				</div>
			</div>
			<div
				class="min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--color-leiste-rand)_transparent] overflow-y-auto px-2.5 pb-3"
			>
				{#each gruppen as g (g.titel)}
					{#if g.titel}<p
							id="gruppe-{g.titel}"
							class="px-[11px] pt-3.5 pb-1 text-klein text-leiste-leise [@media(max-height:920px)]:md:pt-2.5 {schmal
								? 'md:mx-3 md:my-2 md:h-px md:overflow-hidden md:bg-leiste-aktiv md:p-0!'
								: ''}"
						>
							<span class={schmal ? 'md:sr-only' : ''}>{g.titel}</span>
						</p>{/if}
					<ul class="space-y-0.5" aria-labelledby={g.titel ? `gruppe-${g.titel}` : undefined}>
						{#each g.eintraege as n (n.href)}<li>{@render eintrag(n)}</li>{/each}
					</ul>
				{/each}
			</div>
			<div class="shrink-0 border-t border-leiste-aktiv px-2.5 pt-2 pb-2.5">
				<ul class="space-y-0.5">
					{#each unten as n (n.href)}<li>{@render eintrag(n)}</li>{/each}
				</ul>
				<div class="mt-1 flex items-center gap-0.5 text-leiste-leise {schmal ? 'md:flex-col' : ''}">
					<!-- Version für alle sichtbar; führt zu den Neuerungen -->
					<a
						href={resolve('/aenderungen')}
						class="min-w-0 flex-1 truncate rounded-md px-[11px] py-2 text-xs hover:text-white {schmal
							? 'md:px-1'
							: ''}"
						title="Version {data.version.replace(/^v/, '')} – Neuerungen ansehen"
						><span class={schmal ? 'md:hidden' : ''}>{data.version}</span>{#if schmal}<span
								class="max-md:hidden">{kurzVersion(data.version)}</span
							>{/if}</a
					>
					<button
						type="button"
						class="group relative flex size-9 items-center justify-center rounded-md tipp-anker hover:bg-leiste-aktiv hover:text-white"
						aria-label="Darstellung: {THEMA_TEXT[thema]} – klicken zum Wechseln"
						title={schmal ? undefined : `Darstellung: ${THEMA_TEXT[thema]}`}
						onclick={themaWechseln}
					>
						<Icon name={THEMA_ICON[thema]} klasse="size-[18px]" />
						{#if schmal}{@render tipp(`Darstellung: ${THEMA_TEXT[thema]}`)}{/if}
					</button>
					<button
						type="button"
						class="group relative flex size-9 items-center justify-center rounded-md tipp-anker hover:bg-leiste-aktiv hover:text-white max-md:hidden"
						aria-label={schmal ? 'Menü ausklappen' : 'Menü einklappen'}
						title={schmal ? undefined : 'Menü einklappen'}
						onclick={schmalUmschalten}
					>
						<Icon name={schmal ? 'ausklappen' : 'einklappen'} klasse="size-[18px]" />
						{#if schmal}{@render tipp('Menü ausklappen')}{/if}
					</button>
				</div>
			</div>
		</nav>
		<div class="min-w-0 flex-1" id="inhalt" tabindex="-1">
			<UpdateFrage />
			{@render children()}
		</div>
		<GlobaleSuche bind:this={suche} {schmal} />
		<Glocke liste={data.benachrichtigungen?.liste ?? []} bind:offen={glockeOffen} />
	</div>
{:else}
	{@render children()}
{/if}

<Bestaetigung />
