<script lang="ts">
	import { page } from '$app/state';
	import type { ResolvedPathname } from '$app/types';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	/** Absolute App-Pfade (gegen die Routen typgeprüft), werden mit page.url.pathname verglichen. */
	const gruppen: { titel: string; tabs: { href: ResolvedPathname; label: string }[] }[] = [
		{
			titel: 'Firma und Belege',
			tabs: [
				{ href: '/einstellungen', label: 'Firma & Bank' },
				{ href: '/einstellungen/nummernkreise', label: 'Nummernkreise' },
				{ href: '/einstellungen/texte', label: 'Texte & Zahlungsbedingungen' }
			]
		},
		{
			titel: 'Daten',
			tabs: [
				{ href: '/einstellungen/datev', label: 'DATEV' },
				{ href: '/einstellungen/datensicherung', label: 'Datensicherung' },
				{ href: '/einstellungen/import', label: 'Import & Export' }
			]
		},
		{
			titel: 'App',
			tabs: [
				{ href: '/einstellungen/funktionen', label: 'Funktionen & Ansicht' },
				{ href: '/einstellungen/benachrichtigungen', label: 'Benachrichtigungen' },
				{ href: '/einstellungen/updates', label: 'Updates' },
				{ href: '/einstellungen/konto', label: 'Konto & Daten' }
			]
		}
	];
	/** Auf schmalen Bildschirmen liegen alle in einer Zeile; der aktuelle soll zu sehen sein */
	function zeigeAktuellen(nav: HTMLElement) {
		const a = page.url.pathname && nav.querySelector<HTMLElement>('[aria-current]');
		if (a) nav.scrollLeft = a.offsetLeft - nav.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2;
	}
</script>

<Kopfzeile titel="Einstellungen" />
<div class="xl:grid xl:grid-cols-[13rem_minmax(0,1fr)] xl:items-start">
	<nav
		{@attach zeigeAktuellen}
		class="max-xl:reiterleiste xl:sticky xl:top-16 xl:space-y-4 xl:py-5 xl:pl-4 print:hidden"
		aria-label="Einstellungen"
	>
		{#each gruppen as g (g.titel)}
			<div class="max-xl:contents">
				<p class="mb-1 hidden px-3 text-klein text-leise xl:block">{g.titel}</p>
				{#each g.tabs as t (t.href)}
					<a
						href={t.href}
						class="max-xl:reiter xl:randreiter"
						aria-current={page.url.pathname === t.href ? 'page' : undefined}>{t.label}</a
					>
				{/each}
			</div>
		{/each}
	</nav>
	<main class="min-w-0 p-3 md:p-6 xl:pt-5">{@render children()}</main>
</div>
