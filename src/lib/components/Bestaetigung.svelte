<script lang="ts">
	import { bestaetigung } from '#lib/bestaetigung.svelte.js';

	let dialog: HTMLDialogElement | undefined = $state();
	$effect(() => {
		if (bestaetigung.offen && dialog && !dialog.open) dialog.showModal();
		if (!bestaetigung.offen && dialog?.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	class="m-auto w-[min(28rem,92vw)] fenster"
	aria-labelledby="bestaetigung-titel"
	onclose={() => bestaetigung.offen?.antwort(false)}
>
	{#if bestaetigung.offen}
		{@const o = bestaetigung.offen}
		<div class="space-y-4">
			<h2 id="bestaetigung-titel" class="ueberschrift-abschnitt">Bitte bestätigen</h2>
			<p class="text-sm whitespace-pre-line text-stone-700">{o.text}</p>
			<div class="flex justify-end gap-3">
				<button type="button" class="knopf-sekundaer" onclick={() => o.antwort(false)}
					>Abbrechen</button
				>
				<!-- svelte-ignore a11y_autofocus -->
				<button
					type="button"
					autofocus
					class={o.gefahr ? 'knopf bg-gefahr' : 'knopf-primaer'}
					onclick={() => o.antwort(true)}>{o.knopf}</button
				>
			</div>
		</div>
	{/if}
</dialog>
