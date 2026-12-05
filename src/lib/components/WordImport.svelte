<script lang="ts">
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';
	import { enhance } from '$app/forms';
	import { aktion } from '#lib/aktion.js';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { heuteIso } from '#lib/domain/datum.js';
	import type { WordEintrag } from '#lib/server/wordImport.js';

	let {
		vorschau,
		ergebnis,
		fehler
	}: {
		vorschau: {
			eintraege: WordEintrag[];
			kunden: { id: number; name: string; nummer: string }[];
			dateiname: string;
		} | null;
		ergebnis: { notizen: number; todos: number; ohneKunde: number } | null;
		fehler: string | null;
	} = $props();

	// Kein $derived: Die Einträge werden einzeln per bind: bearbeitet und brauchen die tiefe
	// Reaktivität von $state.
	// eslint-disable-next-line svelte/prefer-writable-derived
	let eintraege = $state<WordEintrag[]>([]);
	let nurOhneKunde = $state(false);
	let laeuft = $state(false);
	$effect(() => {
		eintraege = vorschau ? vorschau.eintraege.map((e) => ({ ...e })) : [];
	});
	const sichtbar = $derived(
		eintraege
			.map((e, i) => ({ e, i }))
			.filter(({ e }) => !nurOhneKunde || (e.kundeId === null && e.typ !== 'ueberspringen'))
	);
	const zaehle = (f: (e: WordEintrag) => boolean) => eintraege.filter(f).length;
	const feld = 'w-full rounded-md border-stone-300 text-sm';
</script>

<section class="rounded-lg bg-white p-6 shadow-sm">
	<h2 class="ueberschrift-abschnitt">Notizen & To-dos aus Word übernehmen</h2>
	<p class="mt-1 text-sm text-stone-600">
		Word-Datei (.docx) hochladen. Überschriften bzw. fette Zeilen mit dem Kundennamen ordnen die
		folgenden Einträge dem Kunden zu; ein Datum am Absatzanfang („12.03.2025:“) beginnt eine neue
		Notiz; Kontrollkästchen, „[ ]“ oder „To-do:“ werden To-dos. In der Vorschau kannst du alles
		korrigieren.
	</p>
	<form
		method="POST"
		action={aktion('wordVorschau')}
		enctype="multipart/form-data"
		use:enhance={() => {
			laeuft = true;
			return async ({ update }) => {
				await update();
				laeuft = false;
			};
		}}
		class="mt-4 flex flex-wrap items-center gap-3"
	>
		<Ablagefeld
			klasse="w-full"
			name="datei"
			accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
			required
			text="Word-Datei (.docx) hierher ziehen"
		/>
		<button
			disabled={laeuft}
			class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
			>{laeuft ? 'Lese …' : 'Vorschau anzeigen'}</button
		>
	</form>
	{#if fehler}<Hinweis art="fehler" text={fehler} />{/if}
	{#if ergebnis}
		<p class="mt-4 rounded bg-teal-50 p-3 text-sm text-teal-900">
			✓ {ergebnis.notizen} Notizen und {ergebnis.todos} To-dos übernommen{ergebnis.ohneKunde
				? ` · ${ergebnis.ohneKunde} Notizen ohne Kunde übersprungen`
				: ''}.
		</p>
	{/if}

	{#if vorschau && !ergebnis}
		<div class="mt-6 flex flex-wrap items-center gap-4 text-sm">
			<b>{vorschau.dateiname}</b>
			<span
				>{zaehle((e) => e.typ === 'notiz')} Notizen · {zaehle((e) => e.typ === 'todo')} To-dos · {zaehle(
					(e) => e.typ === 'ueberspringen'
				)} übersprungen</span
			>
			<span
				class={zaehle((e) => e.kundeId === null && e.typ === 'notiz')
					? 'text-amber-800'
					: 'text-stone-500'}
				>{zaehle((e) => e.kundeId === null && e.typ === 'notiz')} Notizen ohne Kunde</span
			>
			<label class="flex items-center gap-2"
				><input type="checkbox" bind:checked={nurOhneKunde} class="rounded border-stone-300" /> nur Einträge
				ohne Kunde</label
			>
		</div>
		<div class="mt-3 max-h-[70vh] overflow-auto rounded border border-stone-200">
			<table class="w-full text-left text-sm">
				<thead class="sticky top-0 bg-stone-50 text-stone-500">
					<tr
						><th class="p-2 font-medium">Typ</th><th class="p-2 font-medium">Kunde</th><th
							class="p-2 font-medium">Datum</th
						><th class="p-2 font-medium">Text</th></tr
					>
				</thead>
				<tbody>
					{#each sichtbar as { e, i } (i)}
						<tr
							class="border-t border-stone-100 align-top {e.typ === 'ueberspringen'
								? 'opacity-50'
								: ''}"
						>
							<td class="w-32 p-2">
								<select bind:value={e.typ} class={feld} aria-label="Typ">
									<option value="notiz">Notiz</option><option value="todo">To-do</option><option
										value="ueberspringen">überspringen</option
									>
								</select>
								{#if e.typ === 'todo'}<label class="mt-1 flex items-center gap-1 text-xs"
										><input
											type="checkbox"
											bind:checked={e.erledigt}
											class="rounded border-stone-300"
										/> erledigt</label
									>{/if}
							</td>
							<td class="w-56 p-2">
								<select
									bind:value={e.kundeId}
									class="{feld} {e.kundeId === null && e.typ === 'notiz' ? 'border-amber-500' : ''}"
									aria-label="Kunde"
								>
									<option value={null}>– ohne Kunde –</option>
									{#each vorschau.kunden as k (k.id)}<option value={k.id}>{k.name}</option>{/each}
								</select>
								{#if e.abschnitt}<span class="mt-1 block text-xs text-stone-500"
										>Abschnitt: {e.abschnitt}</span
									>{/if}
							</td>
							<td class="w-40 p-2"
								><input type="date" bind:value={e.datum} class={feld} aria-label="Datum" /></td
							>
							<td class="p-2"
								><textarea
									bind:value={e.text}
									rows={Math.min(6, e.text.split('\n').length + 1)}
									class={feld}
									aria-label="Text"></textarea></td
							>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<form
			method="POST"
			action={aktion('wordImportieren')}
			use:enhance={() => {
				laeuft = true;
				return async ({ update }) => {
					await update();
					laeuft = false;
				};
			}}
			class="mt-4 flex flex-wrap items-center gap-3"
		>
			<input type="hidden" name="eintraege" value={JSON.stringify(eintraege)} />
			<label class="text-sm text-stone-600"
				>Notizen ohne Datum erhalten das Datum <input
					type="date"
					name="standardDatum"
					value={heuteIso()}
					class="ml-1 rounded-md border-stone-300 text-sm"
				/></label
			>
			<button
				disabled={laeuft}
				class="rounded-full bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
				>{laeuft ? 'Übernehme …' : 'Übernehmen'}</button
			>
			<span class="text-xs text-stone-500"
				>Notizen ohne Kunde werden übersprungen. Bereits vorhandene Notizen (gleicher Text und Tag)
				werden nicht doppelt angelegt.</span
			>
		</form>
	{/if}
</section>
