<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	const texte: Record<number, string> = {
		404: 'Diese Seite gibt es (noch) nicht.',
		403: 'Dafür fehlt die Berechtigung.',
		500: 'Da ist etwas schiefgegangen. Bitte versuche es erneut.'
	};
</script>

<svelte:head><title>Fehler {page.status} · Rechenschaft</title></svelte:head>
<Kopfzeile titel="Fehler {page.status}" />
<main class="p-3 md:p-6">
	<section class="max-w-2xl blatt border-l-4 border-l-rot p-4 md:p-6">
		<p class="ueberschrift-abschnitt text-rot">{texte[page.status] ?? page.error?.message}</p>
		{#if page.status !== 404 && page.error?.message}<p class="mt-2 text-sm text-leise">
				{page.error.message}
			</p>{/if}
		<div class="mt-4 flex flex-wrap items-center gap-3">
			<a href={resolve('/')} class={page.status >= 500 ? 'knopf-sekundaer' : 'knopf-primaer'}
				>Zur Übersicht</a
			>
			{#if page.status >= 500}
				<!-- Der Fehler steht schon im Fehlerprotokoll; die Meldung schickt es auf Wunsch mit -->
				<a href={resolve('/rueckmeldung?art=fehler')} class="knopf-primaer">Fehler melden</a>
			{/if}
		</div>
	</section>
</main>
