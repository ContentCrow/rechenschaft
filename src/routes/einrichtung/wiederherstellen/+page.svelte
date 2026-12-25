<script lang="ts">
	import Einstieg from '#lib/components/Einstieg.svelte';
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { desktop } from '#lib/desktop.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const werte = $derived(form && 'werte' in form ? (form.werte as Record<string, string>) : {});
	let art = $state<'ordner' | 's3' | 'sftp'>('ordner');
	let ordner = $state('');
	$effect(() => {
		if (werte.art) art = werte.art as typeof art;
		if (werte.ordner) ordner = werte.ordner;
	});
	const token = $derived(form && 'token' in form ? String(form.token) : '');
	const generationen = $derived(
		form && 'generationen' in form ? (form.generationen as { id: string; zeit: string }[]) : null
	);
	const sshToken = $derived(
		form && 'sshToken' in form ? String(form.sshToken) : (werte.sshToken ?? '')
	);
	const sshOeffentlich = $derived(
		form && 'oeffentlich' in form
			? String(form.oeffentlich)
			: form && 'sshOeffentlich' in form
				? String(form.sshOeffentlich ?? '')
				: ''
	);
	let arbeitet = $state(false);
	const laeuft = () => {
		arbeitet = true;
		return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: false });
			arbeitet = false;
		};
	};
	const datum = (iso: string) =>
		new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
	async function waehleOrdner() {
		const p = await desktop()?.waehleOrdner?.('Ordner mit der Sicherung wählen');
		if (p) ordner = p;
	}
	const feld = 'feld mt-1';
</script>

<svelte:head><title>Aus einer Sicherung wiederherstellen · Rechenschaft</title></svelte:head>

<main class="flex min-h-screen items-center justify-center bg-seite p-4">
	<Einstieg
		><div class="space-y-5">
			<div>
				<h1 class="ueberschrift-seite">Aus einer Sicherung wiederherstellen</h1>
				<p class="mt-1 text-sm text-leise">
					Du brauchst das Notfallblatt und Zugang zum Sicherungsziel. Deine Daten werden geprüft und
					danach übernommen; Rechenschaft startet dabei einmal neu.
				</p>
			</div>

			{#if !data.moeglich}
				<p class="text-normal">Die Wiederherstellung gibt es nur in der Desktop-App.</p>
			{:else if data.hindernis}
				<p class="rounded-md bg-klaeren-hell p-3 text-sm text-klaeren">{data.hindernis}</p>
			{:else if form && 'neustart' in form}
				<div role="status" class="rounded-md bg-stein p-4 text-sm text-stein-text">
					<p class="font-semibold">Sicherung geprüft – Rechenschaft startet neu.</p>
					<p class="mt-1">
						Stand vom {datum(String(form.erstelltAm))} mit {form.dateien} Dateien. Nach dem Neustart sind
						deine Daten wieder da.
					</p>
				</div>
			{:else if generationen && token}
				<form method="POST" action="?/wiederherstellen" use:enhance={laeuft} class="space-y-4">
					<input type="hidden" name="token" value={token} />
					<fieldset class="space-y-2 text-sm">
						<legend class="feld-label">Welcher Stand?</legend>
						{#each generationen as g, i (g.id)}
							<label class="flex items-center gap-2">
								<input
									type="radio"
									name="schnappschuss"
									value={g.id}
									checked={i === 0}
									class="border-linie-stark"
								/>
								{datum(g.zeit)}{i === 0 ? ' (neuester)' : ''}
							</label>
						{/each}
					</fieldset>
					<button class="knopf-primaer" disabled={arbeitet}>
						{arbeitet ? 'Wird geprüft …' : 'Prüfen und wiederherstellen'}
					</button>
				</form>
			{:else}
				<fieldset class="flex flex-wrap gap-4 text-sm">
					<legend class="feld-label">Wo liegt die Sicherung?</legend>
					{#each [['ordner', 'Ordner'], ['s3', 'S3-kompatibel'], ['sftp', 'SFTP']] as [wert, label] (wert)}
						<label class="flex items-center gap-2">
							<input
								type="radio"
								name="zielart"
								value={wert}
								bind:group={art}
								class="border-linie-stark"
							/>
							{label}
						</label>
					{/each}
				</fieldset>
				{#if art === 'sftp'}
					<div class="rounded-md border border-linie p-3 text-sm">
						<p class="text-stone-700">
							Für SFTP einen neuen Schlüssel erzeugen und beim Anbieter hinterlegen (der alte lag
							auf dem verlorenen Rechner).
						</p>
						{#if sshOeffentlich}
							<code class="mt-2 block rounded bg-stein p-2 text-klein break-all select-all"
								>{sshOeffentlich}</code
							>
						{:else}
							<form method="POST" action="?/schluessel" use:enhance class="mt-2">
								<button class="knopf-sekundaer">Schlüssel erzeugen</button>
							</form>
						{/if}
					</div>
				{/if}
				<form method="POST" action="?/suchen" use:enhance={laeuft} class="space-y-3">
					<input type="hidden" name="art" value={art} />
					<input type="hidden" name="sshToken" value={sshToken} />
					{#if art === 'ordner'}
						<label class="block">
							<span class="feld-label">Ordner der Sicherung</span>
							<div class="mt-1 flex flex-wrap gap-2">
								<input name="ordner" class="feld" bind:value={ordner} />
								{#if desktop()?.waehleOrdner}
									<button type="button" class="knopf-sekundaer" onclick={waehleOrdner}
										>Wählen …</button
									>
								{/if}
							</div>
						</label>
					{:else if art === 's3'}
						<div class="grid gap-3 md:grid-cols-2">
							<label class="block md:col-span-2"
								><span class="feld-label">Endpunkt</span><input
									name="endpunkt"
									class={feld}
									value={werte.endpunkt ?? ''}
									placeholder="https://…"
								/></label
							>
							<label class="block"
								><span class="feld-label">Bucket</span><input
									name="bucket"
									class={feld}
									value={werte.bucket ?? ''}
								/></label
							>
							<label class="block"
								><span class="feld-label">Unterordner</span><input
									name="unterordner"
									class={feld}
									value={werte.unterordner ?? 'rechenschaft'}
								/></label
							>
							<label class="block"
								><span class="feld-label">Schlüssel-ID</span><input
									name="schluesselId"
									class={feld}
									autocomplete="off"
									value={werte.schluesselId ?? ''}
								/></label
							>
							<label class="block"
								><span class="feld-label">Geheimer Schlüssel</span><input
									name="geheim"
									type="password"
									class={feld}
									autocomplete="off"
								/></label
							>
							<label class="block"
								><span class="feld-label">Region (falls verlangt)</span><input
									name="region"
									class={feld}
									value={werte.region ?? ''}
								/></label
							>
						</div>
					{:else}
						<div class="grid gap-3 md:grid-cols-2">
							<label class="block"
								><span class="feld-label">Benutzer</span><input
									name="nutzer"
									class={feld}
									value={werte.nutzer ?? ''}
								/></label
							>
							<label class="block"
								><span class="feld-label">Server</span><input
									name="host"
									class={feld}
									value={werte.host ?? ''}
								/></label
							>
							<label class="block"
								><span class="feld-label">Port</span><input
									name="port"
									class={feld}
									value={werte.port ?? '23'}
								/></label
							>
							<label class="block"
								><span class="feld-label">Pfad</span><input
									name="pfad"
									class={feld}
									value={werte.pfad ?? '/rechenschaft'}
								/></label
							>
						</div>
					{/if}
					<label class="block">
						<span class="feld-label">Sicherungspasswort (Notfallblatt, Punkt 1)</span>
						<input
							name="passwort"
							class="{feld} font-mono"
							autocomplete="off"
							placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
						/>
					</label>
					<label class="block">
						<span class="feld-label">Wiederherstellungsschlüssel (Notfallblatt, Punkt 2)</span>
						<textarea
							name="schluessel"
							rows="2"
							class="{feld} font-mono"
							autocomplete="off"
							spellcheck="false"></textarea>
					</label>
					<div class="flex flex-wrap items-center gap-3">
						<button class="knopf-primaer" disabled={arbeitet || (art === 'sftp' && !sshToken)}>
							{arbeitet ? 'Wird gesucht …' : 'Sicherungen suchen'}
						</button>
						<a href={resolve('/einrichtung')} class="knopf-sekundaer">Zurück zur Einrichtung</a>
					</div>
				</form>
			{/if}

			{#if form && 'fehler' in form && form.fehler}
				<p role="alert" class="rounded bg-rot-hell p-3 text-sm text-rot">{form.fehler}</p>
			{/if}
		</div>
	</Einstieg>
</main>
