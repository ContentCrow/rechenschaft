<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { mitBestaetigung } from '#lib/bestaetigung.svelte.js';
	import { desktop } from '#lib/desktop.js';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const karte = 'blatt p-4 md:p-6';
	const ARTEN = { ordner: 'Ordner', s3: 'S3-kompatibel', sftp: 'SFTP' } as const;
	const FARBE = { gruen: 'bg-stein-text', gelb: 'bg-klaeren', rot: 'bg-rot' } as const;
	const datum = (iso: string | null) =>
		iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '–';

	// Neues Ziel
	const werte = $derived(form && 'werte' in form ? (form.werte as Record<string, string>) : null);
	let art = $state<'ordner' | 's3' | 'sftp'>('ordner');
	let ordner = $state('');
	$effect(() => {
		if (werte?.art) art = werte.art as typeof art;
		if (werte?.ordner) ordner = werte.ordner;
	});
	const sshToken = $derived(
		form && 'sshToken' in form ? String(form.sshToken) : (werte?.sshToken ?? '')
	);
	const sshOeffentlich = $derived(
		form && 'oeffentlich' in form
			? String(form.oeffentlich)
			: form && 'sshOeffentlich' in form
				? String(form.sshOeffentlich ?? '')
				: ''
	);
	let pruefe = $state(false);
	let probeLaeuft = $state<number | null>(null);

	async function waehleOrdner() {
		const p = await desktop()?.waehleOrdner?.('Ordner für die Datensicherung wählen');
		if (p) ordner = p;
	}

	// Während einer Sicherung oder Probe (auch der selbsttätigen) den Stand abfragen
	let laeuft = $derived(data.laeuft);
	let proben = $derived(data.proben);
	onMount(() => {
		const takt = setInterval(async () => {
			if (!laeuft && !proben.length) return;
			const s = await (await fetch(resolve('/einstellungen/datensicherung/stand'))).json();
			const fertig = (laeuft && !s.laeuft) || proben.some((id) => !s.proben.includes(id));
			laeuft = s.laeuft;
			proben = s.proben;
			if (fertig) await invalidateAll();
		}, 2000);
		return () => clearInterval(takt);
	});
	const nachJetzt =
		() =>
		async ({ update }: { update: () => Promise<void> }) => {
			laeuft = true;
			await update();
		};
</script>

<svelte:head><title>Datensicherung · Einstellungen · Rechenschaft</title></svelte:head>

<div class="max-w-3xl space-y-6">
	<section class={karte}>
		<h2 class="flex items-center gap-1 ueberschrift-abschnitt">
			Datensicherung
			<InfoTipp
				text="Rechenschaft sichert täglich und vor dem Beenden in alle aktiven Ziele: den verschlüsselten Datenstand und zusätzlich einen Export in offenen Formaten. Alte Stände bleiben über zehn Jahre erhalten (30 Tage, 12 Wochen, 24 Monate, 11 Jahre)."
			/>
		</h2>
		{#if !data.programm}
			<p class="mt-2 text-normal">Die Datensicherung gibt es nur in der Desktop-App.</p>
		{:else}
			<div class="mt-3 flex flex-wrap items-center gap-3" role="status">
				<span class="size-3 rounded-full {FARBE[data.ampel.farbe]}" aria-hidden="true"></span>
				<span class="text-normal"
					>{laeuft
						? 'Sicherung läuft …'
						: proben.length
							? 'Wiederherstellungsprobe läuft …'
							: data.ampel.text}</span
				>
				{#if data.ziele.length}
					<form method="POST" action="?/jetzt" use:enhance={nachJetzt} class="ml-auto">
						<button class="knopf-primaer" disabled={laeuft}>Jetzt sichern</button>
					</form>
				{/if}
			</div>
		{/if}
	</section>

	{#if data.wiederhergestellt}
		<section class="{karte} border-l-4 border-l-stein-text" role="status">
			<h2 class="ueberschrift-abschnitt">Wiederhergestellt</h2>
			<p class="mt-2 text-normal">
				Deine Daten wurden aus der Sicherung vom {datum(data.wiederhergestellt.erstelltAm)} wiederhergestellt
				({data.wiederhergestellt.dateien} Dateien, vorher geprüft). Der Wiederherstellungsschlüssel liegt
				jetzt im Schlüsselbund dieses Rechners. Bei SFTP-Zielen bitte den neuen Schlüssel als Zugang eintragen;
				dafür das Ziel neu anlegen.
			</p>
			<form method="POST" action="?/hinweisWeg" use:enhance class="mt-3">
				<button class="knopf-sekundaer">Verstanden</button>
			</form>
		</section>
	{/if}

	{#if data.programm}
		<section class="{karte} {data.notfallblattAktuell ? '' : 'border-l-4 border-l-klaeren'}">
			<h2 class="ueberschrift-abschnitt">Notfallblatt</h2>
			<p class="mt-2 text-normal">
				Auf dem Notfallblatt stehen Sicherungspasswort und Wiederherstellungsschlüssel. Nur damit
				lassen sich die verschlüsselten Daten auf einem anderen Rechner wiederherstellen – der
				Schlüsselbund dieses Rechners hilft dort nicht. Bitte ausdrucken, getrennt vom Rechner
				aufbewahren und die PDF-Datei danach löschen.
			</p>
			{#if data.notfallblattAktuell}
				<p class="mt-2 text-sm text-stein-text">
					✓ Bestätigt am {datum(data.notfallblattBestaetigt)}. Nach dem Einrichten neuer Ziele lohnt
					sich ein neuer Ausdruck.
				</p>
			{:else}
				<p class="mt-2 text-sm text-klaeren">
					{data.notfallblattBestaetigt
						? 'Passwort oder Schlüssel haben sich geändert – bitte ein neues Blatt drucken.'
						: 'Noch nicht bestätigt. Rechnungen lassen sich erst danach abschließen.'}
				</p>
			{/if}
			<div class="mt-3 flex flex-wrap items-center gap-3">
				<a
					href={resolve('/einstellungen/datensicherung/notfallblatt')}
					class="knopf-sekundaer"
					download>Notfallblatt (PDF)</a
				>
				{#if !data.notfallblattAktuell}
					<form
						method="POST"
						action="?/notfallblatt"
						use:enhance={mitBestaetigung(
							'Hast du das Notfallblatt ausgedruckt und getrennt vom Rechner aufbewahrt?'
						)}
					>
						<button class="knopf-sekundaer">Ausgedruckt und aufbewahrt</button>
					</form>
				{/if}
			</div>
		</section>

		<section class={karte}>
			<h2 class="ueberschrift-abschnitt">Ziele</h2>
			{#if !data.ziele.length}
				<p class="mt-2 text-normal">
					Noch kein Ziel. Am sichersten ist ein Ort außerhalb dieses Rechners: eine externe Platte,
					ein Sync-Ordner (Nextcloud, OneDrive …), ein S3-Speicher oder ein SFTP-Server.
				</p>
			{/if}
			<ul class="mt-3 divide-y divide-linie">
				{#each data.ziele as z (z.id)}
					<li class="py-3">
						<div class="flex flex-wrap items-start gap-3">
							<div class="min-w-0 flex-1">
								<p class="font-semibold text-stone-900">
									<span
										class="mr-1 inline-block size-2.5 rounded-full {FARBE[z.ampel.farbe]}"
										aria-hidden="true"
									></span>{z.name}
									<span class="text-hinweis font-normal"
										>· {ARTEN[z.art]}{z.aktiv ? '' : ' · pausiert'}</span
									>
								</p>
								<p class="text-hinweis break-all">{z.adresse}</p>
								<p class="text-sm text-leise">
									Zuletzt gesichert: {datum(z.letzteSicherungAm)} · Letzte Probe: {datum(
										z.letzteProbeAm
									)}
								</p>
								{#if z.aktiv && z.ampel.farbe !== 'gruen'}<p class="text-sm text-stone-800">
										{z.ampel.text}
									</p>{/if}
								{#if z.letzterFehler}<p class="text-sm text-rot">
										Letzte Sicherung fehlgeschlagen: {z.letzterFehler}
									</p>{/if}
								{#if z.probeFehler}<p class="text-sm text-rot">
										Letzte Probe fehlgeschlagen: {z.probeFehler}
									</p>{/if}
								{#if z.gleichesLaufwerk}
									<p class="text-sm text-klaeren">
										Liegt auf demselben Laufwerk wie die Daten – schützt nicht vor einem Defekt oder
										Diebstahl des Rechners.
									</p>
								{/if}
								{#if z.oeffentlicherSchluessel}
									<details class="mt-1 text-sm">
										<summary class="cursor-pointer text-teal-700"
											>Öffentlicher SSH-Schlüssel</summary
										>
										<code class="mt-1 block rounded bg-stein p-2 text-klein break-all select-all"
											>{z.oeffentlicherSchluessel}</code
										>
									</details>
								{/if}
							</div>
							<div class="flex flex-wrap gap-2">
								<form method="POST" action="?/jetzt" use:enhance={nachJetzt}>
									<input type="hidden" name="id" value={z.id} />
									<button class="knopf-sekundaer" disabled={laeuft || !z.aktiv}>Sichern</button>
								</form>
								<form
									method="POST"
									action="?/probe"
									use:enhance={() => {
										probeLaeuft = z.id;
										return async ({ update }) => {
											await update();
											probeLaeuft = null;
										};
									}}
								>
									<input type="hidden" name="id" value={z.id} />
									<button
										class="knopf-sekundaer"
										disabled={laeuft ||
											probeLaeuft !== null ||
											proben.length > 0 ||
											!z.letzteSicherungAm}
										title="Wiederherstellungsprobe: Archiv prüfen und den neuesten Stand testweise auspacken"
										>{probeLaeuft === z.id || proben.includes(z.id) ? 'Prüft …' : 'Probe'}</button
									>
								</form>
								<form method="POST" action="?/schalten" use:enhance>
									<input type="hidden" name="id" value={z.id} />
									<input type="hidden" name="aktiv" value={z.aktiv ? '0' : '1'} />
									<button class="knopf-sekundaer">{z.aktiv ? 'Pausieren' : 'Aktivieren'}</button>
								</form>
								<form
									method="POST"
									action="?/entfernen"
									use:enhance={mitBestaetigung(
										`Ziel „${z.name}“ entfernen? Die Sicherungen dort bleiben erhalten, es wird nur nicht mehr dorthin gesichert.`
									)}
								>
									<input type="hidden" name="id" value={z.id} />
									<button class="knopf-gefahr">Entfernen</button>
								</form>
							</div>
						</div>
					</li>
				{/each}
			</ul>
		</section>

		<section class={karte}>
			<h2 class="flex items-center gap-1 ueberschrift-abschnitt">
				Ziel hinzufügen
				<InfoTipp
					text="Beim Speichern prüft Rechenschaft das Ziel und legt dort ein verschlüsseltes Sicherungsarchiv an. Ein vorhandenes Archiv mit anderem Passwort bleibt unberührt."
				/>
			</h2>
			<fieldset class="mt-3 flex flex-wrap gap-4 text-sm">
				<legend class="sr-only">Art des Ziels</legend>
				{#each Object.entries(ARTEN) as [wert, label] (wert)}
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
				<div class="mt-4 rounded-md border border-linie p-3 text-sm">
					<p class="text-stone-700">
						SFTP braucht einen Schlüssel statt eines Passworts. Rechenschaft erzeugt ihn; den
						öffentlichen Teil hinterlegst du beim Anbieter (z. B. Hetzner Storage Box:
						„SSH-Schlüssel“).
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

			<form
				method="POST"
				action="?/anlegen"
				class="mt-4 space-y-3"
				use:enhance={() => {
					pruefe = true;
					return async ({ update }) => {
						await update({ reset: false });
						pruefe = false;
					};
				}}
			>
				<input type="hidden" name="art" value={art} />
				<input type="hidden" name="sshToken" value={sshToken} />
				<label class="block">
					<span class="feld-label"
						>Name <span class="font-normal text-leise">(freiwillig)</span></span
					>
					<input
						name="name"
						class="mt-1 feld md:max-w-sm"
						value={werte?.name ?? ''}
						placeholder="z. B. Externe Platte"
					/>
				</label>

				{#if art === 'ordner'}
					<label class="block">
						<span class="feld-label">Ordner</span>
						<div class="mt-1 flex flex-wrap gap-2">
							<input
								name="ordner"
								class="feld"
								bind:value={ordner}
								placeholder="z. B. E:\Rechenschaft-Sicherung"
							/>
							{#if desktop()?.waehleOrdner}
								<button type="button" class="knopf-sekundaer" onclick={waehleOrdner}
									>Ordner wählen …</button
								>
							{/if}
						</div>
					</label>
				{:else if art === 's3'}
					<div class="grid gap-3 md:grid-cols-2">
						<label class="block md:col-span-2">
							<span class="feld-label">Endpunkt</span>
							<input
								name="endpunkt"
								class="mt-1 feld"
								value={werte?.endpunkt ?? ''}
								placeholder="https://s3.eu-central-003.backblazeb2.com"
							/>
						</label>
						<label class="block">
							<span class="feld-label">Bucket</span>
							<input name="bucket" class="mt-1 feld" value={werte?.bucket ?? ''} />
						</label>
						<label class="block">
							<span class="feld-label"
								>Unterordner <span class="font-normal text-leise">(freiwillig)</span></span
							>
							<input
								name="unterordner"
								class="mt-1 feld"
								value={werte?.unterordner ?? 'rechenschaft'}
							/>
						</label>
						<label class="block">
							<span class="feld-label">Schlüssel-ID</span>
							<input
								name="schluesselId"
								class="mt-1 feld"
								autocomplete="off"
								value={werte?.schluesselId ?? ''}
							/>
						</label>
						<label class="block">
							<span class="feld-label">Geheimer Schlüssel</span>
							<input name="geheim" type="password" class="mt-1 feld" autocomplete="off" />
						</label>
						<label class="block">
							<span class="feld-label"
								>Region <span class="font-normal text-leise">(falls verlangt)</span></span
							>
							<input
								name="region"
								class="mt-1 feld"
								value={werte?.region ?? ''}
								placeholder="z. B. eu-central-003"
							/>
						</label>
					</div>
				{:else}
					<div class="grid gap-3 md:grid-cols-2">
						<label class="block">
							<span class="feld-label">Benutzer</span>
							<input
								name="nutzer"
								class="mt-1 feld"
								value={werte?.nutzer ?? ''}
								placeholder="u123456"
							/>
						</label>
						<label class="block">
							<span class="feld-label">Server</span>
							<input
								name="host"
								class="mt-1 feld"
								value={werte?.host ?? ''}
								placeholder="u123456.your-storagebox.de"
							/>
						</label>
						<label class="block">
							<span class="feld-label">Port</span>
							<input
								name="port"
								class="mt-1 feld"
								value={werte?.port ?? '23'}
								inputmode="numeric"
							/>
						</label>
						<label class="block">
							<span class="feld-label">Pfad</span>
							<input name="pfad" class="mt-1 feld" value={werte?.pfad ?? '/rechenschaft'} />
						</label>
					</div>
				{/if}

				<div class="flex flex-wrap items-center gap-3">
					<button
						class={data.ziele.length ? 'knopf-sekundaer' : 'knopf-primaer'}
						disabled={pruefe || (art === 'sftp' && !sshToken)}
					>
						{pruefe ? 'Wird geprüft …' : 'Prüfen und speichern'}
					</button>
					{#if form && 'fehler' in form && form.fehler}<Hinweis
							art="fehler"
							text={String(form.fehler)}
						/>{/if}
					{#if form && 'angelegt' in form}<Hinweis
							text={`Ziel „${form.angelegt}“ eingerichtet.`}
						/>{/if}
				</div>
			</form>
		</section>

		{#if data.laeufe.length}
			<section class={karte}>
				<h2 class="ueberschrift-abschnitt">Verlauf</h2>
				<ul class="mt-2 space-y-1 text-sm">
					{#each data.laeufe as l (l.id)}
						<li class="flex gap-2">
							<span class={l.ok ? 'text-stein-text' : 'text-rot'}>{l.ok ? '✓' : '✗'}</span>
							<span class="text-leise tabular-nums">{datum(l.beginn)}</span>
							<span class="text-leise">{data.ziele.find((z) => z.id === l.zielId)?.name ?? ''}</span
							>
							<span class="min-w-0 flex-1 break-words text-stone-800"
								>{l.art === 'probe' ? 'Probe: ' : ''}{l.meldung}</span
							>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</div>
