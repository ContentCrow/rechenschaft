<script lang="ts">
	import { resolve } from '$app/paths';
	import AnwendungsPasswort from '#lib/components/AnwendungsPasswort.svelte';
	import GefahrDialog from '#lib/components/GefahrDialog.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let zuruecksetzen: GefahrDialog | undefined = $state();
	let loeschen: GefahrDialog | undefined = $state();
	const fehlerFuer = (b: string) =>
		form && 'bereich' in form && form.bereich === b ? String(form.fehler) : null;
	const karte = 'rounded-lg bg-white p-4 shadow-sm md:p-6';

	// Nach einem Fehler den passenden Dialog wieder öffnen
	$effect(() => {
		if (fehlerFuer('zuruecksetzen')) zuruecksetzen?.oeffnen();
		if (fehlerFuer('loeschen')) loeschen?.oeffnen();
	});
</script>

<svelte:head><title>Konto &amp; Daten · Einstellungen · Rechenschaft</title></svelte:head>

{#snippet bleibt()}
	<p>
		<strong>Nicht erfasst</strong> sind Sicherungen und Exporte außerhalb der App – diese bitte dort selbst
		löschen.
	</p>
{/snippet}

<div class="mx-auto max-w-3xl space-y-6">
	<AnwendungsPasswort />

	<section class={karte}>
		<h2 class="ueberschrift-abschnitt">Zuerst exportieren</h2>
		<p class="mt-2 text-sm text-stone-600">
			Bevor du Daten zurücksetzt oder alles löschst: Der <strong>Rechenschaft-Export</strong> enthält
			alle Daten, Einstellungen und Dokumente als ZIP und lässt sich in eine neue Instanz einspielen.
			Für das Finanzamt gelten Aufbewahrungsfristen (in der Regel 8–10 Jahre) – Rechnungen und Belege
			also vorher sichern.
		</p>
		<a href={resolve('/einstellungen/import')} class="mt-3 knopf-sekundaer"
			>Zu Import &amp; Export</a
		>
	</section>

	<section class="{karte} border border-red-200">
		<h2 class="ueberschrift-abschnitt">Daten zurücksetzen</h2>
		<p class="mt-2 text-sm text-stone-600">
			Löscht <strong>alle Daten und Dokumente</strong> deiner Firma: Kunden, Artikel, Rechnungen, Angebote,
			Ausgaben, Anlagen, Finanzierungen, Notizen, To-dos, Zeiten, Belege, Logo und Unterschrift, dazu
			Firmenangaben, Bankdaten, Nummernkreise, Vorlage, Texte und Einstellungen. Danach ist die Firma
			wie neu eingerichtet. Auch der Papierkorb und ein Bestand, der vor einer Wiederherstellung aufgehoben
			wurde, werden gelöscht.
		</p>
		<p class="mt-2 text-sm text-stone-600">
			<strong>Bleibt erhalten:</strong> die Einrichtung ({data.email}), das Anwendungspasswort und
			die eingerichtete Datensicherung.
		</p>
		<button
			type="button"
			class="mt-4 knopf-gefahr border border-red-300"
			onclick={() => zuruecksetzen?.oeffnen()}>Daten zurücksetzen …</button
		>
	</section>

	<section class="{karte} border border-red-200">
		<h2 class="ueberschrift-abschnitt">Alles löschen</h2>
		<p class="mt-2 text-sm text-stone-600">
			Löscht alles wie beim Zurücksetzen, dazu die Einrichtung selbst sowie Ziele, Zugangsdaten und
			Passwort der Datensicherung. Die Archive an den Zielen bleiben, öffnen lassen sie sich dann
			nur noch mit dem Notfallblatt. Rechenschaft startet danach wieder mit der Einrichtung, als
			wäre es neu installiert.
		</p>
		<button type="button" class="mt-4 knopf bg-gefahr" onclick={() => loeschen?.oeffnen()}
			>Alles löschen …</button
		>
	</section>
</div>

<GefahrDialog
	bind:this={zuruecksetzen}
	titel="Alle Daten zurücksetzen?"
	wort={data.woerter.zuruecksetzen}
	aktion="?/zuruecksetzen"
	knopf="Endgültig zurücksetzen"
	fehler={fehlerFuer('zuruecksetzen')}
>
	{#snippet inhalt()}
		<p>
			Gelöscht werden alle Kunden, Rechnungen, Angebote, Ausgaben, Belege und sonstigen Dokumente,
			alle Einstellungen sowie Papierkorb und Datenbank-Kopien vor Updates.
		</p>
		{@render bleibt()}
	{/snippet}
</GefahrDialog>

<GefahrDialog
	bind:this={loeschen}
	titel="Alles löschen?"
	wort={data.woerter.loeschen}
	aktion="?/loeschen"
	knopf="Endgültig löschen"
	fehler={fehlerFuer('loeschen')}
>
	{#snippet inhalt()}
		<p>
			Gelöscht werden die Einrichtung, alle Daten und Dokumente, Papierkorb und Datenbank-Kopien.
		</p>
		{@render bleibt()}
	{/snippet}
</GefahrDialog>
