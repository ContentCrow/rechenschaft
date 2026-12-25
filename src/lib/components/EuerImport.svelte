<script lang="ts">
	import { resolve } from '$app/paths';
	import Ablagefeld from '#lib/components/Ablagefeld.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import Status from '#lib/components/Status.svelte';
	import type { Status as Aussehen } from '#lib/domain/status.js';
	import { formatEuro, formatProzent } from '#lib/domain/geld.js';
	import { formatDatum } from '#lib/domain/datum.js';
	import { FINANZIERUNGSARTEN, vorzeichenBetrag } from '#lib/domain/euer.js';
	import type { EuerImportAnalyse } from '#lib/server/importEuer.js';

	let {
		vorschau,
		ergebnis,
		fehler
	}: {
		vorschau: (EuerImportAnalyse & { sitzung: string }) | null;
		ergebnis: {
			ausgaben: number;
			belege: number;
			finanzierungen: number;
			zahlungsdaten: number;
			zahlungen: number;
		} | null;
		fehler: string | null;
	} = $props();

	let dateien = $state<FileList | null>(null);
	let sitzung = $state('');
	let fortschritt = $state({ fertig: 0, gesamt: 0, fehler: [] as string[] });
	let laeuft = $state(false);
	let vorschauFormular: HTMLFormElement | undefined = $state();

	async function hochladen() {
		const liste = [...(dateien ?? [])];
		if (!liste.length) return;
		laeuft = true;
		sitzung = crypto.randomUUID();
		fortschritt = { fertig: 0, gesamt: liste.length, fehler: [] };
		for (const d of liste) {
			const antwort = await fetch(
				`/einstellungen/import/hochladen?sitzung=${sitzung}&name=${encodeURIComponent(d.name)}`,
				{ method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: d }
			);
			if (!antwort.ok)
				fortschritt.fehler.push(
					`${d.name}: ${(await antwort.json().catch(() => ({ message: antwort.statusText }))).message}`
				);
			fortschritt.fertig++;
		}
		vorschauFormular?.requestSubmit();
	}
	const fertig =
		() =>
		async ({ update }: { update: () => Promise<void> }) => {
			await update();
			laeuft = false;
		};

	const marke: Record<string, [string, Aussehen]> = {
		neu: ['Neu', ['laeuft', 'plus']],
		'belege-nachreichen': ['Beleg ergänzen', ['laeuft', 'kette']],
		vorhanden: ['Vorhanden', ['ruht', 'haken']],
		fehler: ['Fehler', ['rot', 'dreieck']],
		aktualisieren: ['Datum übernehmen', ['laeuft', 'stift']],
		'zahlung-neu': ['Zahlung erfassen', ['laeuft', 'geld']],
		unveraendert: ['Passt', ['ruht', 'haken']],
		uebersprungen: ['Übersprungen', ['ruht', 'durchgestrichen']]
	};
	const zaehle = <T extends { aktion: string }>(l: T[], ...a: string[]) =>
		l.filter((e) => a.includes(e.aktion)).length;
	const importierbar = $derived(
		vorschau
			? zaehle(vorschau.ausgaben, 'neu', 'belege-nachreichen') +
					zaehle(vorschau.finanzierungen, 'neu') +
					zaehle(vorschau.einnahmen, 'aktualisieren', 'zahlung-neu')
			: 0
	);
</script>

<section class="blatt p-4 md:p-6">
	<h2 class="ueberschrift-abschnitt">Ausgaben & Finanzierungen aus der EÜR-Tabelle importieren</h2>
	<ol class="mt-2 list-inside list-decimal space-y-1 text-sm text-leise">
		<li>
			Die <b>EÜR-Tabelle (.xlsx)</b> auswählen. Erkannt werden die Blätter <b>Ausgaben</b>,
			<b>Finanzierung</b> und <b>Einnahmen</b> an ihren Spaltenköpfen. Eine einfache Liste mit Kopfzeile
			(Beleg Nr., Rechnungsdatum, Zahlungsdatum, Beleg - Geschäftsvorgang, Betrag brutto, UST, Bemerkung,
			optional Zahlungsempfänger) geht auch.
		</li>
		<li>
			Die <b>Belege</b> (PDF, JPG, PNG) dazulegen. Zugeordnet wird über die dreistellige Nummer im
			Dateinamen: <code>001_Netcup.pdf</code> → Beleg-Nr. 1.
		</li>
		<li>Alles zusammen auswählen und hochladen. Gespeichert wird erst nach der Vorschau.</li>
	</ol>
	<p class="mt-2 text-klein text-leise">
		Aus dem Blatt „Einnahmen“ werden nur Zahlungsdaten übernommen: Sie ersetzen das vorläufige Datum
		aus dem invoiz-Import. Steht der Empfänger in Klammern („Webhosting (Netcup)“), wird er
		abgetrennt. Bereits importierte Zeilen werden erkannt und nicht doppelt angelegt.
	</p>
	<div class="mt-4 flex flex-wrap items-center gap-3">
		<Ablagefeld
			klasse="w-full"
			accept=".xlsx,.pdf,.jpg,.jpeg,.png"
			bind:dateien
			mehrere
			text="EÜR-Tabelle (.xlsx) und Belege hierher ziehen"
			hinweis="Mehrere Dateien auf einmal möglich"
		/>
		<button
			type="button"
			disabled={laeuft || !dateien?.length}
			onclick={hochladen}
			class="knopf-sekundaer"
		>
			{laeuft
				? `Lade hoch … ${fortschritt.fertig} / ${fortschritt.gesamt}`
				: `${dateien?.length ?? 0} Dateien hochladen & prüfen`}
		</button>
	</div>
	{#each fortschritt.fehler as f (f)}<Hinweis art="fehler" text={f} />{/each}
	{#if fehler}<Hinweis art="fehler" text={fehler} />{/if}
	<form
		method="POST"
		action={aktion('euerVorschau')}
		use:enhance={fertig}
		bind:this={vorschauFormular}
		class="hidden"
	>
		<input type="hidden" name="sitzung" value={sitzung} />
	</form>
</section>

{#if ergebnis}
	<section class="blatt p-4 md:p-6">
		<p class="text-stein-text">
			✓ {ergebnis.ausgaben} Ausgaben, {ergebnis.belege} Belege, {ergebnis.finanzierungen} Finanzierungen
			importiert · {ergebnis.zahlungsdaten} Zahlungsdaten gesetzt · {ergebnis.zahlungen} Zahlungseingänge
			erfasst.
		</p>
		<p class="mt-2 flex flex-wrap gap-4 text-sm">
			<a href={resolve('/ausgaben')} class="text-teal-700 underline">Zu den Ausgaben</a>
			<a href={resolve('/finanzierungen')} class="text-teal-700 underline">Zu den Finanzierungen</a>
			<a href={resolve('/euer')} class="text-teal-700 underline">Zur EÜR</a>
		</p>
	</section>
{/if}

{#if vorschau}
	<section class="blatt">
		<div class="flex flex-wrap items-start justify-between gap-4 border-b border-linie p-4 md:p-6">
			<div class="text-sm text-leise">
				<h2 class="ueberschrift-abschnitt text-stone-900">Vorschau EÜR-Import</h2>
				<p class="mt-1">
					Tabelle: {vorschau.tabelle ?? '–'} · {vorschau.anzahlBelege} Belegdateien · Blätter:
					{[vorschau.blaetter.ausgaben, vorschau.blaetter.finanzierung, vorschau.blaetter.einnahmen]
						.filter(Boolean)
						.join(', ') || '–'}
				</p>
				{#each vorschau.allgemein as a (a)}<p class="mt-1 text-klaeren">{a}</p>{/each}
				{#if vorschau.ungenutzt.length}
					<details class="mt-2 text-klaeren">
						<summary class="cursor-pointer"
							>{vorschau.ungenutzt.length} Belegdateien nicht zugeordnet</summary
						>
						<ul class="mt-1 list-inside list-disc">
							{#each vorschau.ungenutzt as u (u.datei)}<li>{u.datei}: {u.grund}</li>{/each}
						</ul>
					</details>
				{/if}
			</div>
			<form
				method="POST"
				action={aktion('euerImportieren')}
				use:enhance={() => {
					laeuft = true;
					return fertig();
				}}
			>
				<input type="hidden" name="sitzung" value={vorschau.sitzung} />
				<button disabled={importierbar === 0 || laeuft} class="knopf-primaer">
					{laeuft ? 'Importiere …' : `${importierbar} Änderungen übernehmen`}
				</button>
			</form>
		</div>

		{#if vorschau.ausgaben.length}
			<h3 class="px-6 pt-4 text-lg font-semibold">
				Ausgaben <span class="text-sm font-normal text-leise"
					>{zaehle(vorschau.ausgaben, 'neu')} neu · {zaehle(
						vorschau.ausgaben,
						'belege-nachreichen'
					)} Belege ergänzen · {zaehle(vorschau.ausgaben, 'vorhanden')} vorhanden ·
					<span class="text-rot">{zaehle(vorschau.ausgaben, 'fehler')} Fehler</span></span
				>
			</h3>
			<div class="overflow-x-auto">
				<table class="kontotabelle">
					<thead>
						<tr>
							<th>Aktion</th>
							<th>Nr.</th>
							<th>Empfänger / Beschreibung</th>
							<th>Beleg</th>
							<th>Bezahlt</th>
							<th class="text-right">Brutto</th>
							<th>USt</th>
							<th>Dateien</th>
							<th>Hinweise</th>
						</tr>
					</thead>
					<tbody>
						{#each vorschau.ausgaben as e (e.zeile.zeile)}
							{@const [t, k] = marke[e.aktion]}
							<tr class="align-top">
								<td class="py-1.5"><Status text={t} status={k} /></td>
								<td class="py-1.5 tabular-nums">{e.nummer}</td>
								<td class="py-1.5"
									><span class="font-semibold">{e.zeile.empfaenger || '–'}</span><span
										class="block text-klein text-leise">{e.zeile.beschreibung}</span
									></td
								>
								<td class="py-1.5 whitespace-nowrap tabular-nums"
									>{formatDatum(e.zeile.belegdatum)}</td
								>
								<td class="py-1.5 whitespace-nowrap tabular-nums"
									>{e.zeile.zahlungsdatum ? formatDatum(e.zeile.zahlungsdatum) : 'offen'}</td
								>
								<td class="py-1.5 text-right whitespace-nowrap tabular-nums"
									>{formatEuro(e.zeile.bruttoCent)}</td
								>
								<td class="py-1.5 whitespace-nowrap"
									>{formatProzent(e.zeile.steuersatzHundertstel)}</td
								>
								<td class="py-1.5 text-klein"
									>{#each e.belege as b (b)}<span class="block">📎 {b}</span>{/each}</td
								>
								<td class="py-1.5 text-klein">
									{#each e.zeile.fehler as f (f)}<p class="text-rot">{f}</p>{/each}
									{#each e.zeile.hinweise as h (h)}<p class="text-klaeren">{h}</p>{/each}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		{#if vorschau.finanzierungen.length}
			<h3 class="px-6 pt-6 text-lg font-semibold">
				Finanzierungen <span class="text-sm font-normal text-leise"
					>{zaehle(vorschau.finanzierungen, 'neu')} neu · {zaehle(
						vorschau.finanzierungen,
						'vorhanden'
					)}
					vorhanden ·
					<span class="text-rot">{zaehle(vorschau.finanzierungen, 'fehler')} Fehler</span></span
				>
			</h3>
			<div class="overflow-x-auto">
				<table class="kontotabelle">
					<tbody>
						{#each vorschau.finanzierungen as e (e.zeile.zeile)}
							{@const [t, k] = marke[e.aktion]}
							{@const b = e.zeile.art ? vorzeichenBetrag(e.zeile.art, e.zeile.betragCent) : 0}
							<tr class="align-top">
								<td class="w-40 py-1.5"><Status text={t} status={k} /></td>
								<td class="py-1.5 whitespace-nowrap tabular-nums">{formatDatum(e.zeile.datum)}</td>
								<td class="py-1.5">{e.zeile.art ? FINANZIERUNGSARTEN[e.zeile.art].titel : '?'}</td>
								<td class="py-1.5 text-leise"
									>{e.zeile.art && e.zeile.beschreibung === FINANZIERUNGSARTEN[e.zeile.art].titel
										? ''
										: e.zeile.beschreibung}</td
								>
								<td class="py-1.5 text-right whitespace-nowrap tabular-nums"
									>{b > 0 ? '+' : ''}{formatEuro(b)}</td
								>
								<td class="py-1.5 text-klein text-rot">{e.zeile.fehler.join(' · ')}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		{#if vorschau.einnahmen.length}
			<details
				class="px-6 py-6"
				open={zaehle(vorschau.einnahmen, 'aktualisieren', 'zahlung-neu') > 0}
			>
				<summary class="cursor-pointer text-lg font-semibold">
					Zahlungsdaten der Einnahmen <span class="text-sm font-normal text-leise"
						>{zaehle(vorschau.einnahmen, 'aktualisieren')} Datum übernehmen · {zaehle(
							vorschau.einnahmen,
							'zahlung-neu'
						)}
						Zahlung erfassen · {zaehle(vorschau.einnahmen, 'unveraendert')} passen · {zaehle(
							vorschau.einnahmen,
							'uebersprungen'
						)}
						übersprungen</span
					>
				</summary>
				<div class="mt-3 overflow-x-auto">
					<table class="kontotabelle">
						<tbody>
							{#each vorschau.einnahmen as e (e.zeile.zeile)}
								{@const [t, k] = marke[e.aktion]}
								<tr class="border-b border-linie last:border-0">
									<td class="w-36 py-1.5 pr-4"
										><span
											class="rounded-full px-2 py-0.5 text-klein font-semibold whitespace-nowrap {k}"
											>{t}</span
										></td
									>
									<td class="py-1.5 pr-4 tabular-nums">{e.zeile.nummerRoh}</td>
									<td class="py-1.5 pr-4 tabular-nums"
										>{e.zeile.zahlungsdatum ? formatDatum(e.zeile.zahlungsdatum) : '–'}</td
									>
									<td class="py-1.5 text-klein text-leise">{e.grund}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</details>
		{/if}
	</section>
{/if}
