<script lang="ts">
	import { page } from '$app/state';
	import type { ResolvedPathname } from '$app/types';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	/** Absolute App-Pfade (gegen die Routen typgeprüft), werden mit page.url.pathname verglichen. */
	const tabs: { href: ResolvedPathname; label: string }[] = [
		{ href: '/einstellungen', label: 'Firma & Bank' },
		{ href: '/einstellungen/nummernkreise', label: 'Nummernkreise' },
		{ href: '/einstellungen/texte', label: 'Texte & Zahlungsbedingungen' },
		{ href: '/einstellungen/import', label: 'Import & Export' },
		{ href: '/einstellungen/datev', label: 'DATEV' },
		{ href: '/einstellungen/funktionen', label: 'Funktionen & Ansicht' },
		{ href: '/einstellungen/benachrichtigungen', label: 'Benachrichtigungen' },
		{ href: '/einstellungen/datensicherung', label: 'Datensicherung' },
		{ href: '/einstellungen/updates', label: 'Updates' },
		{ href: '/einstellungen/konto', label: 'Konto & Daten' }
	];
</script>

<Kopfzeile titel="Einstellungen" />
<nav
	class="flex gap-1 overflow-x-auto border-b border-stone-200 bg-white px-2 whitespace-nowrap md:px-6"
	aria-label="Einstellungen"
>
	{#each tabs as t (t.href)}
		<a
			href={t.href}
			class="border-b-2 px-3 py-3 text-sm {page.url.pathname === t.href
				? 'border-teal-700 font-medium text-teal-800'
				: 'border-transparent text-stone-600 hover:text-stone-900'}"
			aria-current={page.url.pathname === t.href ? 'page' : undefined}>{t.label}</a
		>
	{/each}
</nav>
<main class="p-3 md:p-6">{@render children()}</main>
