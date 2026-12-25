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
	/** Der genaueste Treffer: /artikel/lager gehört nicht zugleich zu /artikel */
	const aktuell = $derived(
		sichtbar
			.filter((r) => page.url.pathname.startsWith(r.href))
			.sort((a, b) => b.href.length - a.href.length)[0]?.href
	);
	/** Auf schmalen Bildschirmen passen nicht alle Reiter hin; der aktuelle soll zu sehen sein */
	function zeigeAktuellen(nav: HTMLElement) {
		const a = aktuell && nav.querySelector<HTMLElement>('[aria-current]');
		if (a) nav.scrollLeft = a.offsetLeft - nav.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2;
	}
</script>

{#if sichtbar.length > 1}
	<nav {@attach zeigeAktuellen} class="reiterleiste" aria-label="Bereich">
		{#each sichtbar as r (r.href)}
			<a href={r.href} class="reiter" aria-current={r.href === aktuell ? 'page' : undefined}
				>{r.label}</a
			>
		{/each}
	</nav>
{/if}
