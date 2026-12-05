<script lang="ts">
	import { page } from '$app/state';
	import type { ResolvedPathname } from '$app/types';
	import type { Modul } from '#lib/domain/module.js';

	/**
	 * Reiter unter der Kopfzeile, um zwischen zusammengehörigen Bereichen umzuschalten.
	 * `href` als absoluter App-Pfad (gegen die Routen typgeprüft), damit der Vergleich mit
	 * `page.url.pathname` auch bei der Server-Darstellung stimmt.
	 */
	let { reiter }: { reiter: { href: ResolvedPathname; label: string; modul?: Modul }[] } = $props();
	const sichtbar = $derived(reiter.filter((r) => !r.modul || page.data.module?.[r.modul]));
</script>

{#if sichtbar.length > 1}
	<nav
		class="flex gap-1 overflow-x-auto border-b border-stone-200 bg-white px-2 whitespace-nowrap md:px-6 print:hidden"
		aria-label="Bereich"
	>
		{#each sichtbar as r (r.href)}
			{@const aktiv = page.url.pathname.startsWith(r.href)}
			<a
				href={r.href}
				class="border-b-2 px-3 py-3 text-sm {aktiv
					? 'border-teal-700 font-medium text-teal-800'
					: 'border-transparent text-stone-600 hover:text-stone-900'}"
				aria-current={aktiv ? 'page' : undefined}>{r.label}</a
			>
		{/each}
	</nav>
{/if}
