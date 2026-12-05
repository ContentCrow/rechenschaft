<!--
  Die eine Darstellung einer Rechnung – für Bildschirm UND PDF (Chromium druckt diese Komponente).
  Maße nach DIN 5008 Form B (in mm).
  Bewusst ohne Tailwind: eigenes, festes CSS, damit Layoutänderungen an der App das PDF nicht beeinflussen.
-->
<script lang="ts">
	import '@fontsource/open-sans/latin-400.css';
	import '@fontsource/open-sans/latin-600.css';
	import '@fontsource/open-sans/latin-700.css';
	// Erweiterte Zeichen (z. B. ł, ő, č in Namen) – werden nur bei Bedarf geladen
	import '@fontsource/open-sans/latin-ext-400.css';
	import '@fontsource/open-sans/latin-ext-600.css';
	import '@fontsource/open-sans/latin-ext-700.css';
	import type { Dokument } from '#lib/domain/rechnung.js';
	import { bloecke, type Inline } from '#lib/domain/formatierung.js';
	import { formatEuro, formatMenge, formatProzent } from '#lib/domain/geld.js';

	let { dok, druck = false }: { dok: Dokument; druck?: boolean } = $props();
</script>

{#snippet text(teile: Inline[])}{#each teile as t, i (i)}{#if t.fett}<strong>{t.text}</strong
			>{:else if t.kursiv}<em>{t.text}</em>{:else}{t.text}{/if}{/each}{/snippet}

<article class="blatt" class:druck class:bildschirm={!druck}>
	{#if dok.entwurf}<div class="wasserzeichen" aria-hidden="true">ENTWURF</div>{/if}
	<div class="falz" style="top:105mm" aria-hidden="true"></div>
	<div class="falz loch" style="top:148.5mm" aria-hidden="true"></div>
	<div class="falz" style="top:210mm" aria-hidden="true"></div>

	<header class="kopf">
		{#if dok.logoUrl}<img src={dok.logoUrl} alt={dok.kopfText} />{:else}<div class="kopftext">
				{dok.kopfText}
			</div>{/if}
	</header>

	<div class="anschriftfeld">
		<div class="absender">{dok.absenderzeile}</div>
		<address class="empfaenger">
			{#each dok.empfaenger as zeile, i (i)}<div>{zeile}</div>{/each}
		</address>
	</div>

	<dl class="infoblock">
		{#each dok.info as [label, wert] (label)}<dt>{label}</dt>
			<dd>{wert}</dd>{/each}
	</dl>

	<table class="seite">
		<thead><tr><td><div class="abstand-oben"></div></td></tr></thead>
		<tfoot><tr><td><div class="abstand-unten"></div></td></tr></tfoot>
		<tbody>
			<tr>
				<td>
					<div class="kopfraum"></div>
					<div class="inhalt">
						<h1>{dok.titel}</h1>
						{#if dok.untertitel}<p class="untertitel">{dok.untertitel}</p>{/if}
						<!-- Absätze (Leerzeile) und Zeilenumbrüche aus dem Text übernehmen, z. B. Anrede + Einleitung -->
						{#each dok.einleitung.split(/\n\s*\n/).filter((x) => x.trim()) as absatz, a (a)}<p
								class="einleitung"
							>
								{#each absatz.trim().split('\n') as z, i (i)}{#if i}<br />{/if}{z}{/each}
							</p>{/each}

						<table class="positionen">
							<colgroup>
								{#if dok.zeigeNr}<col style="width:13mm" />{/if}
								<col />
								<col style="width:22mm" />
								<col style="width:22mm" />
								{#if dok.zeigeRabatt}<col style="width:16mm" />{/if}
								<col style="width:25mm" />
							</colgroup>
							<thead>
								<tr>
									{#if dok.zeigeNr}<th class="links">Nr.</th>{/if}
									<th class="links">Bezeichnung</th>
									<th class="links">Menge</th>
									<th class="rechts">Preis</th>
									{#if dok.zeigeRabatt}<th class="rechts">Rabatt</th>{/if}
									<th class="rechts">Gesamt</th>
								</tr>
							</thead>
							{#each dok.positionen as p (p.pos)}
								<tbody class="position">
									<tr class="haupt">
										{#if dok.zeigeNr}<td>{p.artikelnummer}</td>{/if}
										<td>{p.bezeichnung}</td>
										<td class="nowrap">{formatMenge(p.mengeZehntausendstel)} {p.einheitName}</td>
										<td class="rechts nowrap">{formatEuro(p.einzelpreisCent)}</td>
										{#if dok.zeigeRabatt}<td class="rechts nowrap"
												>{p.rabattHundertstel ? formatProzent(p.rabattHundertstel) : ''}</td
											>{/if}
										<td class="rechts nowrap">{formatEuro(p.gesamtNettoCent)}</td>
									</tr>
									{#if p.beschreibung.trim()}
										<tr class="beschreibung">
											{#if dok.zeigeNr}<td></td>{/if}
											<td colspan={dok.zeigeRabatt ? 5 : 4}>
												{#each bloecke(p.beschreibung) as b, bi (bi)}
													{#if b.art === 'absatz'}
														<p>
															{#each b.zeilen as z, zi (zi)}{#if zi > 0}<br />{/if}{@render text(
																	z
																)}{/each}
														</p>
													{:else if b.geordnet}
														<ol start={b.start}>
															{#each b.punkte as punkt, pi (pi)}<li>
																	{@render text(punkt)}
																</li>{/each}
														</ol>
													{:else}
														<ul>
															{#each b.punkte as punkt, pi (pi)}<li>
																	{@render text(punkt)}
																</li>{/each}
														</ul>
													{/if}
												{/each}
											</td>
										</tr>
									{/if}
								</tbody>
							{/each}
						</table>

						<div class="summen">
							{#if !dok.kleinunternehmer}
								<div><span>Nettobetrag</span><span>{formatEuro(dok.summen.nettoCent)}</span></div>
								<div><span>Umsatzsteuer</span><span>{formatEuro(dok.summen.steuerCent)}</span></div>
							{/if}
							<div class="gesamt">
								<span>Gesamt</span><span>{formatEuro(dok.summen.bruttoCent)}</span>
							</div>
						</div>

						<div class="hinweise">
							{#each dok.hinweise as h, i (i)}<p>{h}</p>{/each}
							{#each dok.schlusstext.split('\n').filter((z) => z.trim()) as z, i (i)}
								{#if z.trim() === '{unterschrift}'}
									{#if dok.unterschriftUrl}<img
											class="unterschrift"
											src={dok.unterschriftUrl}
											alt="Unterschrift"
										/>{/if}
								{:else}<p>{z}</p>{/if}
							{/each}
						</div>
					</div>
				</td>
			</tr>
		</tbody>
	</table>

	<footer class="fuss">
		{#each dok.fusszeile as spalte, i (i)}
			{@const [titel, ...rest] = spalte.split('\n')}
			<div>
				<strong>{titel}</strong>{#if rest.length}<span class="mehrzeilig"
						>{'\n\n' + rest.join('\n')}</span
					>{/if}
			</div>
		{/each}
	</footer>
</article>

<style>
	@page {
		size: A4;
		margin: 0;
	}
	.blatt {
		--text: #272d30;
		--grau: #656768;
		--linie: #e3e3e3;
		position: relative;
		width: 210mm;
		box-sizing: border-box;
		background: #fff;
		color: var(--text);
		font-family: 'Open Sans', 'Segoe UI', sans-serif;
		font-size: 10.5pt;
		line-height: 1.28;
		-webkit-print-color-adjust: exact;
		print-color-adjust: exact;
	}
	.bildschirm {
		min-height: 297mm;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
	}
	.falz {
		position: absolute;
		left: 0;
		width: 3mm;
		border-top: 0.3mm solid #808080;
	}
	.falz.loch {
		width: 5mm;
	}
	.wasserzeichen {
		position: absolute;
		top: 120mm;
		left: 0;
		right: 0;
		text-align: center;
		font-size: 90pt;
		font-weight: 700;
		color: rgb(0 0 0 / 0.05);
		transform: rotate(-30deg);
		pointer-events: none;
	}
	.kopf {
		position: absolute;
		top: 14mm;
		left: 20mm;
		right: 20mm;
		height: 24mm;
		display: flex;
		justify-content: center;
		align-items: center;
	}
	.kopf img {
		max-height: 24mm;
		max-width: 100%;
	}
	.kopftext {
		font-size: 20pt;
	}
	.anschriftfeld {
		position: absolute;
		top: 45mm;
		left: 20mm;
		width: 85mm;
		height: 45mm;
	}
	.absender {
		position: absolute;
		top: 5.4mm;
		font-size: 7.5pt;
		white-space: nowrap;
		overflow: hidden;
		max-width: 85mm;
	}
	.empfaenger {
		position: absolute;
		top: 12.3mm;
		font-style: normal;
	}
	.infoblock {
		position: absolute;
		top: 57.4mm;
		left: 118mm;
		width: 72mm;
		margin: 0;
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: 4mm;
	}
	.infoblock dt {
		font-weight: 600;
	}
	.infoblock dd {
		margin: 0;
		text-align: right;
	}
	table.seite {
		width: 100%;
		border-collapse: collapse;
	}
	table.seite > thead > tr > td,
	table.seite > tfoot > tr > td,
	table.seite > tbody > tr > td {
		padding: 0;
	}
	.abstand-oben {
		height: 58mm; /* Folgeseiten: Platz für den wiederholten Infoblock */
	}
	.abstand-unten {
		height: 34mm;
	}
	.kopfraum {
		height: 36mm; /* 58 mm Abstand + 36 mm = Titel bei 96 mm */
	}
	.inhalt {
		padding: 0 20mm;
	}
	h1 {
		font-size: 20pt;
		font-weight: 400;
		margin: 0;
		line-height: 1.2;
	}
	.untertitel {
		margin: 0;
		color: var(--grau);
	}
	.unterschrift {
		display: block;
		max-height: 14mm;
		max-width: 60mm;
		margin: 1mm 0;
	}
	.einleitung {
		margin: 2.5mm 0 0;
	}
	.positionen {
		width: 100%;
		margin-top: 9.1mm;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.positionen th {
		font-weight: 600;
		padding: 0 0 1.6mm;
		border-bottom: 0.3mm solid var(--linie);
	}
	.positionen td {
		padding: 0;
		vertical-align: top;
	}
	.positionen .position {
		break-inside: avoid;
	}
	.positionen .haupt td {
		padding-top: 2.7mm;
	}
	.positionen .position:last-of-type td {
		border-bottom: 0.3mm solid var(--linie);
	}
	.positionen .position:last-of-type tr:last-child td {
		padding-bottom: 3mm;
	}
	.positionen .position:last-of-type tr.haupt:not(:last-child) td {
		border-bottom: none;
	}
	.beschreibung td {
		font-size: 9pt;
		line-height: 1.32;
		color: var(--grau);
		padding-top: 0.8mm !important;
	}
	.beschreibung p {
		margin: 0 0 1mm;
	}
	.beschreibung ul,
	.beschreibung ol {
		margin: 0 0 1mm;
		padding-left: 9.2mm;
	}
	.beschreibung ul {
		list-style: disc;
	}
	.beschreibung ol {
		list-style: decimal;
	}
	.beschreibung li::marker {
		font-size: 0.9em;
	}
	.beschreibung strong {
		font-weight: 600;
		color: var(--text);
	}
	.links {
		text-align: left;
	}
	.rechts {
		text-align: right;
	}
	.nowrap {
		white-space: nowrap;
	}
	.summen {
		margin: 5.2mm 0 0 auto;
		width: 62mm;
		break-inside: avoid;
	}
	.summen div {
		display: flex;
		justify-content: space-between;
		padding: 0 0.5mm 1.5mm;
	}
	.summen .gesamt {
		font-weight: 600;
		border-bottom: 0.9mm double var(--linie);
	}
	.hinweise {
		margin-top: 6.4mm;
	}
	.hinweise p {
		margin: 0 0 3.6mm;
		break-inside: avoid;
	}
	/* Kein Abstand nach dem letzten Element: Sonst kann allein der unsichtbare Rand über den
	   Fußbereich ragen und Chromium hängt eine leere Seite an. */
	.inhalt > :last-child,
	.hinweise > :last-child {
		margin-bottom: 0;
	}
	.mehrzeilig {
		white-space: pre-line;
	}
	.fuss {
		position: absolute;
		bottom: 6mm;
		left: 20mm;
		right: 20mm;
		height: 23mm;
		padding-top: 2.5mm;
		border-top: 0.3mm solid var(--linie);
		display: grid;
		grid-template-columns: 1fr 1fr 1fr;
		column-gap: 6mm;
		font-size: 7.5pt;
		line-height: 1.4;
	}
	.fuss strong {
		font-weight: 700;
	}
	.druck .fuss {
		position: fixed; /* wiederholt sich auf jeder gedruckten Seite */
	}
	.druck .wasserzeichen {
		position: fixed;
	}
</style>
