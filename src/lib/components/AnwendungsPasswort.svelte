<script lang="ts">
	import { onMount } from 'svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import {
		desktop,
		PASSWORT_MINDESTLAENGE,
		type DesktopBruecke,
		type PasswortStatus
	} from '#lib/desktop.js';

	/**
	 * Anwendungspasswort der Desktop-App (nur dort sichtbar): Mit Passwort ist der Datenbankschlüssel
	 * daran gebunden statt an den Schlüsselbund des Systems – beim Start muss es eingegeben werden.
	 */
	let bruecke: DesktopBruecke | undefined = $state();
	let status: PasswortStatus | null = $state(null);
	let modus: 'ansicht' | 'festlegen' | 'aendern' | 'entfernen' = $state('ansicht');
	let alt = $state('');
	let neu = $state('');
	let neu2 = $state('');
	let fehler = $state('');
	let meldung = $state('');
	let laeuft = $state(false);
	let code = $state('');
	let notiert = $state(false);
	let sperre: { minuten: number; auswahl: number[] } | null = $state(null);
	let sperrFehler = $state('');

	onMount(async () => {
		bruecke = desktop();
		status = (await bruecke?.passwort.status()) ?? null;
		sperre = (await bruecke?.appSperre?.lesen()) ?? null;
	});

	async function setzeSperre(minuten: number) {
		sperrFehler = '';
		const r = await bruecke?.appSperre?.setzen(minuten);
		if (r?.ok && sperre) sperre.minuten = minuten;
		else sperrFehler = r?.fehler ?? 'Das hat nicht geklappt.';
	}

	function wechsle(m: typeof modus) {
		modus = m;
		alt = neu = neu2 = fehler = '';
		meldung = '';
	}

	async function absenden(e: SubmitEvent) {
		e.preventDefault();
		if (!bruecke) return;
		fehler = '';
		if (modus !== 'entfernen') {
			if (neu.length < PASSWORT_MINDESTLAENGE)
				return (fehler = `Das Passwort braucht mindestens ${PASSWORT_MINDESTLAENGE} Zeichen.`);
			if (neu !== neu2) return (fehler = 'Die beiden Passwörter stimmen nicht überein.');
		}
		laeuft = true;
		try {
			const r =
				modus === 'entfernen'
					? await bruecke.passwort.entfernen(alt)
					: await bruecke.passwort.setzen(alt, neu);
			if (!r.ok) return (fehler = r.fehler ?? 'Das hat nicht geklappt.');
			const vorher = modus;
			status = await bruecke.passwort.status();
			sperre = (await bruecke.appSperre?.lesen()) ?? null;
			wechsle('ansicht');
			meldung =
				vorher === 'entfernen'
					? 'Passwort entfernt. Der Schlüssel liegt wieder im Schlüsselbund des Systems.'
					: vorher === 'aendern'
						? 'Passwort geändert. Dein Wiederherstellungscode bleibt gültig.'
						: 'Passwort festgelegt.';
			if (r.wiederherstellungscode) {
				code = r.wiederherstellungscode;
				notiert = false;
			}
		} catch (err) {
			fehler = `Das hat nicht geklappt: ${(err as Error).message}`;
		} finally {
			laeuft = false;
		}
	}
</script>

{#if bruecke && status}
	<section class="rounded-lg bg-white p-4 shadow-sm md:p-6">
		<h2 class="ueberschrift-abschnitt">Anwendungspasswort</h2>
		<p class="mt-2 text-sm text-stone-600">
			{#if status.gesetzt}
				<strong>Aktiv.</strong> Beim Start fragt Rechenschaft nach dem Passwort. Ohne Passwort oder Wiederherstellungscode
				lassen sich deine Daten nicht öffnen – auch nicht von jemandem mit Zugriff auf dein Benutzerkonto.
			{:else}
				Deine Daten sind verschlüsselt, der Schlüssel liegt im Schlüsselbund deines Benutzerkontos.
				Mit einem Anwendungspasswort ist er zusätzlich an ein Passwort gebunden, das du bei jedem
				Start eingibst – sinnvoll, wenn andere den Rechner mitbenutzen.
			{/if}
		</p>
		{#if status.pflicht}
			<p class="mt-2 text-sm text-stone-600">
				Auf diesem System gibt es keinen Schlüsseldienst, deshalb ist das Passwort Pflicht.
			</p>
		{/if}

		{#if code}
			<div class="mt-4 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
				<p class="font-medium">Dein Wiederherstellungscode</p>
				<p
					class="my-3 rounded border border-dashed border-amber-400 p-3 text-center font-mono text-base tracking-wide select-all"
				>
					{code}
				</p>
				<p>
					Schreib ihn auf und bewahre ihn getrennt vom Rechner auf. Mit ihm öffnest du deine Daten,
					wenn du das Passwort vergisst. Ohne Passwort <strong>und</strong> ohne Code sind die Daten verloren.
					Er wird nur dieses eine Mal angezeigt.
				</p>
				<label class="mt-3 flex items-center gap-2">
					<input type="checkbox" bind:checked={notiert} /> Ich habe den Code aufgeschrieben.
				</label>
				<button
					type="button"
					class="mt-3 knopf-primaer"
					disabled={!notiert}
					onclick={() => (code = '')}>Fertig</button
				>
			</div>
		{:else if modus === 'ansicht'}
			<div class="mt-4 flex flex-wrap gap-2">
				{#if status.gesetzt}
					<button type="button" class="knopf-sekundaer" onclick={() => wechsle('aendern')}
						>Passwort ändern …</button
					>
					{#if !status.pflicht}
						<button type="button" class="knopf-sekundaer" onclick={() => wechsle('entfernen')}
							>Passwort entfernen …</button
						>
					{/if}
				{:else}
					<button type="button" class="knopf-primaer" onclick={() => wechsle('festlegen')}
						>Passwort festlegen …</button
					>
				{/if}
			</div>
			{#if meldung}<Hinweis text={meldung} />{/if}
			{#if status.gesetzt && sperre}
				<div class="mt-6 border-t border-stone-200 pt-4">
					<h3 class="ueberschrift-klein">Sperre nach Leerlauf</h3>
					<p class="mt-1 text-sm text-stone-600">
						Blendet Rechenschaft aus, wenn du den Rechner eine Weile nicht benutzt, beim Sperren des
						Bildschirms und im Ruhezustand. Zum Weiterarbeiten gibst du das Anwendungspasswort ein.
						Das schützt die geöffnete App vor neugierigen Blicken; die Daten selbst schützt das
						Passwort beim Start.
					</p>
					<div class="mt-3 flex flex-wrap items-center gap-3">
						<label class="feld-label flex items-center gap-2">
							Sperren nach
							<select
								class="feld w-auto"
								value={sperre.minuten}
								onchange={(e) => setzeSperre(Number(e.currentTarget.value))}
							>
								{#each sperre.auswahl as m (m)}
									<option value={m}>{m === 0 ? 'nie' : `${m} Minuten`}</option>
								{/each}
							</select>
						</label>
						<button
							type="button"
							class="knopf-sekundaer"
							onclick={() => bruecke?.appSperre?.jetzt()}>Jetzt sperren</button
						>
					</div>
					{#if sperrFehler}<Hinweis art="fehler" text={sperrFehler} />{/if}
				</div>
			{/if}
		{:else}
			<form class="mt-4 grid max-w-sm gap-3" onsubmit={absenden}>
				{#if modus !== 'festlegen'}
					<label class="feld-label">
						{modus === 'entfernen' ? 'Passwort' : 'Bisheriges Passwort'}
						<input
							class="mt-1 feld"
							type="password"
							autocomplete="current-password"
							required
							bind:value={alt}
						/>
					</label>
				{/if}
				{#if modus !== 'entfernen'}
					<label class="feld-label">
						Neues Passwort (mindestens {PASSWORT_MINDESTLAENGE} Zeichen)
						<input
							class="mt-1 feld"
							type="password"
							autocomplete="new-password"
							minlength={PASSWORT_MINDESTLAENGE}
							required
							bind:value={neu}
						/>
					</label>
					<label class="feld-label">
						Neues Passwort wiederholen
						<input
							class="mt-1 feld"
							type="password"
							autocomplete="new-password"
							required
							bind:value={neu2}
						/>
					</label>
				{/if}
				{#if modus === 'festlegen'}
					<p class="text-sm text-stone-600">
						Danach bekommst du einen Wiederherstellungscode für den Fall, dass du das Passwort
						vergisst.
					</p>
				{/if}
				<div class="flex flex-wrap gap-2">
					<button
						type="submit"
						class={modus === 'entfernen' ? 'knopf-gefahr border border-red-300' : 'knopf-primaer'}
						disabled={laeuft}
					>
						{laeuft
							? 'Einen Moment …'
							: modus === 'entfernen'
								? 'Passwort entfernen'
								: modus === 'aendern'
									? 'Passwort ändern'
									: 'Passwort festlegen'}
					</button>
					<button type="button" class="knopf-sekundaer" onclick={() => wechsle('ansicht')}
						>Abbrechen</button
					>
				</div>
				{#if fehler}<Hinweis art="fehler" text={fehler} />{/if}
			</form>
		{/if}
	</section>
{/if}
