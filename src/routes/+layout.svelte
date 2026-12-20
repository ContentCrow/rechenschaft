<script lang="ts">
	import { resolve } from '$app/paths';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import Icon from '#lib/components/Icon.svelte';
	import GlobaleSuche from '#lib/components/GlobaleSuche.svelte';
	import Glocke from '#lib/components/Glocke.svelte';
	import UpdateFrage from '#lib/components/UpdateFrage.svelte';
	import Bestaetigung from '#lib/components/Bestaetigung.svelte';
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
	/** „v0.3.1“ → „0.3“ für das eingeklappte Menü */
	const kurzVersion = (v: string) => /^v?(\d+\.\d+)/.exec(v)?.[1] ?? 'dev';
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

	/** Menü; `modul`: nur sichtbar, wenn eine der Funktionen aktiv ist. */
	const alleEintraege: {
		/** Absoluter App-Pfad (gegen die Routen typgeprüft), wird mit page.url.pathname verglichen. */
		href: ResolvedPathname;
		label: string;
		icon: string;
		module?: Modul[];
		auch?: string[];
		nurAdmin?: boolean;
	}[] = [
		{ href: '/', label: 'Übersicht', icon: 'dashboard' },
		{ href: '/rechnungen', label: 'Rechnungen', icon: 'rechnung', auch: ['/angebote'] },
		{ href: '/kunden', label: 'Kunden', icon: 'kunden' },
		{ href: '/zeiten', label: 'Zeiten', icon: 'uhr', module: ['zeiten'] },
		{ href: '/todos', label: 'To-dos', icon: 'todo', module: ['todos'] },
		{
			href: '/notizen',
			label: 'Notizen',
			icon: 'sprechblase',
			module: ['notizen', 'vereinbarungen']
		},
		{ href: '/artikel', label: 'Artikel', icon: 'artikel', module: ['artikel'] },
		{ href: '/ausgaben', label: 'Ausgaben', icon: 'ausgaben' },
		{
			href: '/finanzierungen',
			label: 'Finanzierungen',
			icon: 'finanzierung',
			module: ['finanzierungen', 'anlagen'],
			auch: ['/anlagen']
		},
		{ href: '/euer', label: 'EÜR', icon: 'euer' },
		{ href: '/einstellungen', label: 'Einstellungen', icon: 'einstellungen' }
	];
	const navigation = $derived(
		alleEintraege
			.filter((n) => !n.module || n.module.some((m) => data.module[m]))
			.map((n): (typeof alleEintraege)[number] =>
				// Finanzierungen aus, Anlagen an → direkt zu den Anlagen
				n.href === '/finanzierungen' && !data.module.finanzierungen
					? { ...n, href: '/anlagen', label: 'Anlagen', icon: 'anlagen' }
					: n
			)
	);
	/** Unten in der Seitenleiste: Rückmeldung an das Projekt (ADR 0010) */
	const rueckmeldung = [
		{ art: 'fehler', label: 'Fehler melden', icon: 'kaefer' },
		{ art: 'vorschlag', label: 'Funktion vorschlagen', icon: 'gluehbirne' }
	];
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
		class="pointer-events-none absolute top-1/2 left-full z-50 ml-3 hidden -translate-y-1/2 tooltip whitespace-nowrap md:group-hover:block md:group-focus-visible:block"
		role="tooltip">{text}</span
	>
{/snippet}

{#if data.nutzer && !page.url.pathname.startsWith('/druck')}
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
			class="immer-dunkel z-40 h-dvh w-64 shrink-0 flex-col bg-stone-900 text-stone-300 max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:overflow-y-auto max-md:shadow-xl md:sticky md:top-0 md:flex print:hidden {schmal
				? 'md:w-16'
				: 'md:w-56'} {menueOffen ? 'flex' : 'hidden'}"
			aria-label="Hauptmenü"
		>
			<!-- gleiche Höhe wie die Kopfzeile (md:min-h-16), damit Logo und Seitentitel auf einer Linie liegen -->
			<div
				class="flex items-center gap-2 px-4 py-4 {schmal
					? 'md:flex-col md:px-2 md:pt-[18px] md:pb-6'
					: 'md:h-16 md:py-0'}"
			>
				<a
					href={resolve('/')}
					class="text-lg font-semibold tracking-tight text-white"
					title="Rechenschaft"
					><span class={schmal ? 'md:hidden' : ''}>Rechenschaft</span>{#if schmal}<span
							class="max-md:hidden">R</span
						>{/if}</a
				>
				<button
					type="button"
					class="group relative rounded-md p-1.5 text-stone-300 hover:bg-stone-800 hover:text-white max-md:hidden {schmal
						? ''
						: 'ml-auto'}"
					aria-label="Suchen (Strg+K)"
					onclick={() => suche?.oeffnen()}
					><Icon name="suche" />{#if schmal}{@render tipp('Suchen (Strg+K)')}{/if}</button
				>
				<button
					type="button"
					class="group relative rounded-md p-1.5 text-stone-300 hover:bg-stone-800 hover:text-white max-md:hidden"
					aria-label="Benachrichtigungen{ungelesen ? ` (${ungelesen} neu)` : ''}"
					onclick={() => (glockeOffen = true)}
					><Icon name="glocke" />{#if ungelesen}<span
							class="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-gefahr px-1 text-center text-[10px] leading-4 font-semibold"
							>{ungelesen > 99 ? '99+' : ungelesen}</span
						>{/if}{#if schmal}{@render tipp('Benachrichtigungen')}{/if}</button
				>
				<button
					type="button"
					class="ml-auto rounded-md p-1.5 text-stone-300 hover:bg-stone-800 hover:text-white md:hidden"
					aria-label="Menü schließen"
					onclick={() => (menueOffen = false)}><Icon name="schliessen" /></button
				>
			</div>
			<ul class="flex-1 space-y-1 px-2">
				{#each navigation as n (n.href)}
					<li>
						<a
							href={n.href}
							class="group relative flex items-center gap-3 rounded-md px-3 py-2.5 text-sm hover:bg-stone-800 hover:text-white md:py-2 {schmal
								? 'md:justify-center md:px-0'
								: ''} {aktiv(n) ? 'bg-stone-800 text-white' : ''}"
							aria-current={aktiv(n) ? 'page' : undefined}
							aria-label={schmal ? n.label : undefined}
						>
							<Icon name={n.icon} />
							<span class={schmal ? 'md:hidden' : ''}>{n.label}</span>
							{#if schmal}{@render tipp(n.label)}{/if}
						</a>
					</li>
				{/each}
			</ul>
			<div class="space-y-1 px-2 pt-2 pb-4">
				{#each rueckmeldung as r (r.art)}
					<a
						href={resolve(`rueckmeldung?art=${r.art}`)}
						class="group relative flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-stone-800 hover:text-white {schmal
							? 'md:justify-center md:px-0'
							: ''} {page.url.pathname === '/rueckmeldung' &&
						(page.url.searchParams.get('art') ?? 'fehler') === r.art
							? 'bg-stone-800 text-white'
							: ''}"
						aria-label={schmal ? r.label : undefined}
					>
						<Icon name={r.icon} />
						<span class={schmal ? 'md:hidden' : ''}>{r.label}</span>
						{#if schmal}{@render tipp(r.label)}{/if}
					</a>
				{/each}
				<button
					type="button"
					class="group relative flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-stone-800 hover:text-white {schmal
						? 'md:justify-center md:px-0'
						: ''}"
					aria-label="Darstellung: {THEMA_TEXT[thema]} – klicken zum Wechseln"
					onclick={themaWechseln}
				>
					<Icon name={THEMA_ICON[thema]} />
					<span class={schmal ? 'md:hidden' : ''}>{THEMA_TEXT[thema]}</span>
					{#if schmal}{@render tipp(`Darstellung: ${THEMA_TEXT[thema]}`)}{/if}
				</button>
				<button
					type="button"
					class="group relative flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-stone-800 hover:text-white max-md:hidden {schmal
						? 'md:justify-center md:px-0'
						: ''}"
					aria-label={schmal ? 'Menü ausklappen' : 'Menü einklappen'}
					onclick={schmalUmschalten}
				>
					<Icon name={schmal ? 'ausklappen' : 'einklappen'} />
					{#if schmal}{@render tipp('Menü ausklappen')}{:else}<span>Einklappen</span>{/if}
				</button>
				<!-- Version für alle sichtbar; führt zu den Neuerungen -->
				<a
					href={resolve('/aenderungen')}
					class="group relative block px-3 pt-2 text-xs text-stone-500 hover:text-stone-300 {schmal
						? 'md:px-0 md:text-center'
						: ''}"
					title="Neuerungen ansehen"
					>{#if schmal}<span class="max-md:hidden">{kurzVersion(data.version)}</span><span
							class="md:hidden">Rechenschaft {data.version}</span
						>{:else}Rechenschaft {data.version}{/if}</a
				>
			</div>
		</nav>
		<div class="min-w-0 flex-1">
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
