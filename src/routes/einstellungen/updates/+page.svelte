<script lang="ts">
	import { onMount } from 'svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { desktop, type AktualisierungsStatus } from '#lib/desktop.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let status: AktualisierungsStatus | null = $state(null);
	let geladen = $state(false);
	const bruecke = () => desktop()?.aktualisierung;

	async function lade() {
		status = (await bruecke()?.status()) ?? null;
		geladen = true;
	}
	onMount(() => {
		lade();
		// Fortschritt beim Suchen und Herunterladen nachführen
		const takt = setInterval(lade, 2000);
		return () => clearInterval(takt);
	});

	async function kanal(k: 'stabil' | 'beta') {
		await bruecke()?.setzeKanal(k);
		await lade();
	}
	async function automatisch(an: boolean) {
		await bruecke()?.setzeAutomatisch(an);
		await lade();
	}
	async function suchen() {
		await bruecke()?.suchen();
		await lade();
	}
	const karte = 'blatt p-4 md:p-6';
	const datum = (iso?: string) =>
		iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
</script>

<svelte:head><title>Updates · Einstellungen · Rechenschaft</title></svelte:head>

<div class="max-w-3xl space-y-6">
	<section class={karte}>
		<h2 class="ueberschrift-abschnitt">Updates</h2>
		{#if !geladen}
			<p class="mt-2 text-sm text-leise">Einen Moment …</p>
		{:else if !status}
			<p class="mt-2 text-sm text-leise">Updates gibt es nur in der installierten Desktop-App.</p>
		{:else}
			<p class="mt-2 text-sm text-leise">
				Installiert: <strong>Rechenschaft {status.version}</strong>{#if data.bau}
					<span class="text-hinweis">(Build {data.bau})</span>{/if}. Neue Versionen werden gemeldet,
				installiert wird noch von Hand über die Download-Seite – automatisch erst, wenn die Pakete
				signiert sind. Deine Daten bleiben dabei unverändert; vor einer Änderung am Datenbestand
				legt die App eine Kopie an.
			</p>
			{#if status.paket === 'macos12'}
				<p class="mt-3 rounded-lg bg-klaeren-hell p-3 text-sm text-klaeren">
					<strong>Paket für macOS 12.</strong> Es enthält eine ältere Browser-Basis (Electron 43), für
					die es voraussichtlich ab Januar 2027 keine Sicherheitskorrekturen mehr gibt. Lässt sich dein
					Mac auf macOS 13 oder neuer aktualisieren, wechsle danach zum normalen Paket. Deine Daten bleiben
					erhalten.
				</p>
			{/if}

			<label class="mt-4 flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					class="mt-0.5 rounded border-linie-stark"
					checked={status.automatisch === true}
					onchange={(e) => automatisch(e.currentTarget.checked)}
				/>
				<span
					><strong>Automatisch nach Updates suchen</strong> – kurz nach dem Start und dann alle sechs
					Stunden fragt Rechenschaft bei GitHub (github.com) nach der neuesten Version. Übertragen wird
					dabei nichts aus deiner Buchhaltung; GitHub sieht wie bei jedem Aufruf deine IP-Adresse. Ohne
					Häkchen sucht Rechenschaft nur, wenn du auf „Nach Updates suchen“ klickst.</span
				>
			</label>

			<fieldset class="mt-4 space-y-2 text-sm">
				<legend class="feld-label">Kanal</legend>
				<label class="flex items-start gap-2">
					<input
						type="radio"
						class="mt-0.5 border-linie-stark"
						name="kanal"
						checked={status.kanal === 'stabil'}
						onchange={() => kanal('stabil')}
					/>
					<span><strong>Stabil</strong> – geprüfte Versionen (empfohlen)</span>
				</label>
				<label class="flex items-start gap-2">
					<input
						type="radio"
						class="mt-0.5 border-linie-stark"
						name="kanal"
						checked={status.kanal === 'beta'}
						onchange={() => kanal('beta')}
					/>
					<span
						><strong>Beta</strong> – neue Funktionen früher, dafür eher mit Fehlern. Zurück auf „Stabil“
						geht es mit der nächsten stabilen Version.</span
					>
				</label>
			</fieldset>

			<div class="mt-4 text-sm" role="status">
				{#if !status.aktiv}
					<p class="text-leise">Im Entwicklungsstart sind Updates ausgeschaltet.</p>
				{:else if status.zustand.art === 'sucht'}
					<p>Suche nach Updates …</p>
				{:else if status.zustand.art === 'verfuegbar'}
					<p>
						<strong>Rechenschaft {status.zustand.version}</strong> ist erschienen. Lade den Installer
						von der Download-Seite und starte ihn; deine Daten bleiben dabei erhalten.
					</p>
					{#if status.paket === 'macos12'}
						<p class="mt-2">
							Nimm dort die Datei mit <strong>macos12</strong> im Namen. Die anderen Mac-Pakete starten
							erst ab macOS 13.
						</p>
					{/if}
					{#if status.zustand.url}
						<a
							href={status.zustand.url}
							class="mt-3 knopf-primaer"
							target="_blank"
							rel="external noopener">Zur Download-Seite</a
						>
					{/if}
				{:else if status.zustand.art === 'ohne-paket'}
					<Hinweis
						art="fehler"
						text={`Rechenschaft ${status.zustand.version} ist erschienen, braucht aber macOS 13 oder neuer. Für macOS 12 gibt es keine neuen Versionen mehr. Deine installierte Version läuft weiter, bekommt aber keine Korrekturen. Aktualisiere macOS oder ziehe mit einer Datensicherung auf einen anderen Rechner um.`}
					/>
				{:else if status.zustand.art === 'laedt'}
					<p>
						Lade Rechenschaft {status.zustand.version} … {status.zustand.fortschritt ?? 0} %
					</p>
				{:else if status.zustand.art === 'heruntergeladen'}
					<p>Rechenschaft {status.zustand.version} ist bereit und wird beim Beenden installiert.</p>
					<button type="button" class="mt-3 knopf-primaer" onclick={() => bruecke()?.neustart()}
						>Jetzt neu starten</button
					>
				{:else if status.zustand.art === 'aktuell'}
					<p class="text-leise">
						Auf dem neuesten Stand (geprüft {datum(status.zustand.geprueftAm)}).
					</p>
				{:else if status.zustand.art === 'keine-stabile'}
					<p class="text-leise">
						Es gibt noch keine stabile Version (geprüft {datum(status.zustand.geprueftAm)}). Wer
						Vorabversionen testen möchte, wählt den Kanal „Beta“.
					</p>
				{:else if status.zustand.art === 'fehler'}
					<Hinweis art="fehler" text={`Suche fehlgeschlagen: ${status.zustand.fehler}`} />
				{/if}
				{#if status.aktiv && !['sucht', 'laedt', 'heruntergeladen'].includes(status.zustand.art)}
					<button
						type="button"
						class="mt-3 {status.zustand.art === 'verfuegbar' && status.zustand.url
							? 'knopf-sekundaer'
							: 'knopf-primaer'}"
						onclick={suchen}>Nach Updates suchen</button
					>
				{/if}
			</div>
		{/if}
	</section>
</div>
