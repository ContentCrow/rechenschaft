<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const b = $derived(data.blatt);
	const ARTEN = { ordner: 'Ordner', s3: 'S3-kompatibel', sftp: 'SFTP' } as const;
	const erstellt = $derived(
		new Date(b.erstellt).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' })
	);
</script>

<svelte:head><title>Notfallblatt – Rechenschaft</title></svelte:head>

<!-- Papier: bleibt hell (wie RechnungsDokument), A4 -->
<article class="blatt">
	<header>
		<h1>Notfallblatt</h1>
		<p class="leise">Rechenschaft · {data.firma} · erstellt am {erstellt}</p>
	</header>

	<p class="warnung">
		<strong>Getrennt vom Rechner aufbewahren</strong>, z. B. bei den Steuerunterlagen oder in einem
		verschlossenen Umschlag. Mit diesem Blatt und einer Sicherung lassen sich alle Daten auf einem
		anderen Rechner wiederherstellen – auch nach Verlust oder Defekt dieses Rechners. Wer beides
		hat, kann alle Daten lesen.
	</p>

	<section>
		<h2>1. Sicherungspasswort</h2>
		<p class="leise">Öffnet die Sicherungsarchive in allen Zielen.</p>
		<p class="geheim">{b.passwort}</p>
	</section>

	<section>
		<h2>2. Wiederherstellungsschlüssel</h2>
		{#if b.schluessel}
			<p class="leise">Öffnet die verschlüsselte Datenbank und die Belege.</p>
			<div class="geheim">
				{#each b.schluessel as zeile, i (i)}<div>{zeile}</div>{/each}
			</div>
			<p class="leise">
				Prüfwert: {b.pruefwert} (zeigt beim Wiederherstellen, ob der Schlüssel stimmt)
			</p>
		{:else}
			<p class="leise">Diese Daten sind nicht verschlüsselt (Entwicklungsbetrieb).</p>
		{/if}
	</section>

	<section>
		<h2>3. Sicherungsziele</h2>
		{#if b.ziele.length}
			<table>
				<thead><tr><th>Name</th><th>Art</th><th>Adresse und Zugang</th></tr></thead>
				<tbody>
					{#each b.ziele as z, i (i)}
						<tr>
							<td>{z.name}</td>
							<td>{ARTEN[z.art]}</td>
							<td class="mono">
								{z.adresse}
								{#if z.s3}<br />Schlüssel-ID: {z.s3.schluesselId}<br />Geheimnis: {z.s3.geheim}{/if}
								{#if z.art === 'sftp'}<br /><span class="leise"
										>Zugang: Login beim Anbieter, dort einen neuen SSH-Schlüssel hinterlegen</span
									>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<p class="leise">
				Noch kein Ziel eingerichtet. Nach dem Einrichten ein neues Blatt drucken, damit die Adressen
				darauf stehen.
			</p>
		{/if}
	</section>

	<section>
		<h2>4. So wird wiederhergestellt</h2>
		<p>
			<strong>Mit Rechenschaft:</strong> Rechenschaft auf dem neuen Rechner installieren (rechenschaft.org),
			beim ersten Start „Aus einer Sicherung wiederherstellen“ wählen, das Ziel angeben und Sicherungspasswort
			sowie Wiederherstellungsschlüssel eintippen.
		</p>
		<p>
			<strong>Ohne Rechenschaft:</strong> Das Programm restic installieren (restic.net) und den Export
			in offenen Formaten holen:
		</p>
		<p class="mono">restic -r &lt;Adresse des Ziels&gt; restore latest --tag export --target .</p>
		<p>
			Die Datei <span class="mono">Rechenschaft_Export.zip</span> enthält alle Rechnungen, Belege und
			Buchungsdaten als PDF, XML und CSV – lesbar mit jedem Programm. Das Sicherungspasswort wird dabei
			abgefragt.
		</p>
	</section>

	<footer class="leise">
		Fassung {b.fassung} · Ändern sich Passwort oder Schlüssel, ein neues Blatt drucken.
	</footer>
</article>

<style>
	@page {
		size: A4;
		margin: 16mm 18mm;
	}
	.blatt {
		font-family: system-ui, sans-serif;
		font-size: 10.5pt;
		line-height: 1.45;
		color: #1c1917;
		background: #fff;
		max-width: 180mm;
		margin: 0 auto;
	}
	h1 {
		font-size: 20pt;
		margin: 0;
	}
	h2 {
		font-size: 12pt;
		margin: 14pt 0 3pt;
	}
	p {
		margin: 3pt 0;
	}
	.leise {
		color: #57534e;
		font-size: 9pt;
	}
	.warnung {
		border: 1.5pt solid #b45309;
		background: #fffbeb;
		padding: 7pt 9pt;
		margin-top: 10pt;
	}
	.geheim {
		font-family: ui-monospace, Consolas, monospace;
		font-size: 13pt;
		letter-spacing: 0.04em;
		border: 1pt solid #a8a29e;
		padding: 6pt 9pt;
		margin: 4pt 0;
		break-inside: avoid;
	}
	.mono {
		font-family: ui-monospace, Consolas, monospace;
		font-size: 9pt;
		word-break: break-all;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 9.5pt;
	}
	th,
	td {
		text-align: left;
		vertical-align: top;
		border-bottom: 0.5pt solid #d6d3d1;
		padding: 3pt 4pt;
	}
	section {
		break-inside: avoid;
	}
	footer {
		margin-top: 16pt;
	}
</style>
