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
</script>

<section class="blatt p-4 md:p-6">
	<h2 class="ueberschrift-abschnitt">Notizen & To-dos aus Word übernehmen</h2>
	<p class="mt-1 text-sm text-leise">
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
		<button disabled={laeuft} class="knopf-sekundaer"
			>{laeuft ? 'Lese …' : 'Vorschau anzeigen'}</button
		>
	</form>
	{#if fehler}<Hinweis art="fehler" text={fehler} />{/if}
	{#if ergebnis}
		<p class="mt-4 rounded-md bg-stein p-3 text-sm text-stein-text">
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
					? 'text-klaeren'
					: 'text-leise'}
				>{zaehle((e) => e.kundeId === null && e.typ === 'notiz')} Notizen ohne Kunde</span
			>
			<label class="flex items-center gap-2"
				><input type="checkbox" bind:checked={nurOhneKunde} class="rounded border-linie-stark" /> nur
				Einträge ohne Kunde</label
			>
		</div>
		<div class="mt-3 max-h-[70vh] overflow-auto rounded border border-linie">
			<table class="kontotabelle">
				<thead class="sticky top-0 bg-flaeche-2 text-leise">
					<tr
						><th class="p-2 font-semibold">Typ</th><th class="p-2 font-semibold">Kunde</th><th
							class="p-2 font-semibold">Datum</th
						><th class="p-2 font-semibold">Text</th></tr
					>
				</thead>
				<tbody>
					{#each sichtbar as { e, i } (i)}
						<tr
							class="border-t border-linie align-top {e.typ === 'ueberspringen'
								? 'bg-flaeche-2 text-leise'
								: ''}"
						>
							<td class="w-32 p-2">
								<select bind:value={e.typ} class="feld min-w-36 pr-9" aria-label="Typ">
									<option value="notiz">Notiz</option><option value="todo">To-do</option><option
										value="ueberspringen">überspringen</option
									>
								</select>
								{#if e.typ === 'todo'}<label class="mt-1 flex items-center gap-1 text-klein"
										><input
											type="checkbox"
											bind:checked={e.erledigt}
											class="rounded border-linie-stark"
										/> erledigt</label
									>{/if}
							</td>
							<td class="w-56 p-2">
								<select
									bind:value={e.kundeId}
									class="feld min-w-48 {e.kundeId === null && e.typ === 'notiz'
										? 'border-klaeren'
										: ''} pr-9"
									aria-label="Kunde"
								>
									<option value={null}>– ohne Kunde –</option>
									{#each vorschau.kunden as k (k.id)}<option value={k.id}>{k.name}</option>{/each}
								</select>
								{#if e.abschnitt}<span class="mt-1 block text-klein text-leise"
										>Abschnitt: {e.abschnitt}</span
									>{/if}
							</td>
							<td class="w-40 p-2"
								><input type="date" bind:value={e.datum} class="feld" aria-label="Datum" /></td
							>
							<td class="p-2"
								><textarea
									bind:value={e.text}
									rows={Math.min(6, e.text.split('\n').length + 1)}
									class="feld"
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
			<label class="text-sm text-leise"
				>Notizen ohne Datum erhalten das Datum <input
					type="date"
					name="standardDatum"
					value={heuteIso()}
					class="mt-1 feld w-auto"
				/></label
			>
			<button disabled={laeuft} class="knopf-primaer"
				>{laeuft ? 'Übernehme …' : 'Einträge übernehmen'}</button
			>
			<span class="text-klein text-leise"
				>Notizen ohne Kunde werden übersprungen. Bereits vorhandene Notizen (gleicher Text und Tag)
				werden nicht doppelt angelegt.</span
			>
		</form>
	{/if}
</section>
