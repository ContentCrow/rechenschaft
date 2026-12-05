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
	class="m-auto w-[calc(100vw-2rem)] max-w-md rounded-xl p-0 shadow-xl backdrop:bg-black/40"
	aria-labelledby="bestaetigung-titel"
	onclose={() => bestaetigung.offen?.antwort(false)}
>
	{#if bestaetigung.offen}
		{@const o = bestaetigung.offen}
		<div class="space-y-4 p-6">
			<h2 id="bestaetigung-titel" class="text-lg font-semibold">Bitte bestätigen</h2>
			<p class="text-sm whitespace-pre-line text-stone-700">{o.text}</p>
			<div class="flex justify-end gap-3">
				<button
					type="button"
					class="rounded-full px-4 py-2 text-sm text-stone-700 hover:bg-stone-100"
					onclick={() => o.antwort(false)}>Abbrechen</button
				>
				<!-- svelte-ignore a11y_autofocus -->
				<button
					type="button"
					autofocus
					class="rounded-full px-4 py-2 text-sm font-medium {o.gefahr
						? 'bg-gefahr'
						: 'bg-teal-700 text-white hover:bg-teal-800'}"
					onclick={() => o.antwort(true)}>{o.knopf}</button
				>
			</div>
		</div>
	{/if}
</dialog>
