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
	<p class="text-stone-700">{texte[page.status] ?? page.error?.message}</p>
	{#if page.status !== 404 && page.error?.message}<p class="mt-2 text-sm text-stone-500">
			{page.error.message}
		</p>{/if}
	<div class="mt-4 flex flex-wrap items-center gap-3">
		<a href={resolve('/')} class="knopf-sekundaer">Zur Übersicht</a>
		{#if page.status >= 500}
			<!-- Der Fehler steht schon im Fehlerprotokoll; die Meldung schickt es auf Wunsch mit -->
			<a href={resolve('/rueckmeldung?art=fehler')} class="knopf-primaer">Fehler melden</a>
		{/if}
	</div>
</main>
