<script lang="ts">
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import type { SvelteSet } from 'svelte/reactivity';
	import type { SammelErgebnis } from '#lib/server/sammel.js';

	interface Aktion {
		wert: string;
		label: string;
		gefahr?: boolean;
		/** Rückfrage vor dem Ausführen; {n} wird durch die Anzahl ersetzt. */
		frage?: string;
		erfolg: string;
	}
	let {
		auswahl,
		aktionen,
		ergebnis
	}: { auswahl: SvelteSet<number>; aktionen: Aktion[]; ergebnis: SammelErgebnis | null } = $props();
	let laeuft = $state(false);
	const text = $derived(aktionen.find((a) => a.wert === ergebnis?.aktion)?.erfolg ?? 'erledigt');
</script>

{#if auswahl.size > 0}
	<form
		method="POST"
		action={aktion('sammel')}
		class="sticky top-[4.5rem] z-10 flex flex-wrap items-center gap-3 rounded-lg bg-stone-900 px-4 py-2 text-sm text-white shadow-lg"
		use:enhance={mitBestaetigung(
			(submitter) => {
				const a = aktionen.find((x) => x.wert === (submitter as HTMLButtonElement | null)?.value);
				return a?.frage ? a.frage.replace('{n}', String(auswahl.size)) : null;
			},
			() => {
				laeuft = true;
				return async ({ update, result }) => {
					await update();
					laeuft = false;
					if (result.type === 'success') auswahl.clear();
				};
			}
		)}
	>
		{#each [...auswahl] as id (id)}<input type="hidden" name="id" value={id} />{/each}
		<span class="font-medium">{auswahl.size} ausgewählt</span>
		{#each aktionen as a (a.wert)}
			<button
				name="aktion"
				value={a.wert}
				disabled={laeuft}
				class="rounded-full px-3 py-1 disabled:opacity-50 {a.gefahr
					? 'bg-gefahr'
					: 'bg-white/10 hover:bg-white/20'}">{a.label}</button
			>
		{/each}
		<button
			type="button"
			class="ml-auto text-stone-300 hover:text-white"
			onclick={() => auswahl.clear()}>Auswahl aufheben</button
		>
	</form>
{/if}

{#if ergebnis}
	<div
		role="status"
		class="rounded-lg p-3 text-sm {ergebnis.fehler.length
			? 'bg-amber-50 text-amber-900'
			: 'bg-teal-50 text-teal-900'}"
	>
		<p>
			{ergebnis.erledigt ? '✓ ' : ''}{ergebnis.erledigt}
			{text}{ergebnis.fehler.length ? `, ${ergebnis.fehler.length} nicht möglich:` : '.'}
		</p>
		{#if ergebnis.fehler.length}
			<details open={ergebnis.fehler.length <= 5} class="mt-1">
				<summary class="cursor-pointer">{ergebnis.fehler.length} Einträge mit Begründung</summary>
				<ul class="mt-1 list-inside list-disc">
					{#each ergebnis.fehler as f, i (i)}<li><b>{f.name}</b>: {f.grund}</li>{/each}
				</ul>
			</details>
		{/if}
	</div>
{/if}
