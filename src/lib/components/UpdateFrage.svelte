<script lang="ts">
	import { onMount } from 'svelte';
	import { desktop } from '#lib/desktop.js';

	/**
	 * Einmalige Frage, ob Rechenschaft von selbst nach Updates suchen darf. Erscheint nur, wenn die
	 * Einrichtung sie nicht gestellt hat (nach einer Wiederherstellung, bei älteren Installationen).
	 */
	let fragen = $state(false);
	onMount(async () => {
		const status = await desktop()?.aktualisierung?.status();
		fragen = Boolean(status?.aktiv && status.automatisch === null);
	});
	async function antworte(an: boolean) {
		fragen = false;
		await desktop()?.aktualisierung?.setzeAutomatisch(an);
	}
</script>

{#if fragen}
	<section
		aria-label="Update-Suche"
		class="flex flex-wrap items-center gap-3 border-b border-linie bg-klaeren-hell px-4 py-3 text-sm text-klaeren print:hidden"
	>
		<p class="min-w-0 flex-1 basis-72">
			Soll Rechenschaft regelmäßig bei GitHub nach neuen Versionen suchen? Aus deiner Buchhaltung
			wird dabei nichts übertragen. Änderbar unter Einstellungen → Updates.
		</p>
		<button type="button" class="knopf-sekundaer" onclick={() => antworte(true)}
			>Automatisch suchen</button
		>
		<button type="button" class="knopf-sekundaer" onclick={() => antworte(false)}
			>Nur von Hand</button
		>
	</section>
{/if}
