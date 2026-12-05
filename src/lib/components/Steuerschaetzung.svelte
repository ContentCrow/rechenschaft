<script lang="ts">
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import { aktion } from '#lib/aktion.js';
	import { enhance } from '$app/forms';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import { formatBetrag, formatEuro } from '#lib/domain/geld.js';
	import {
		ARBEITNEHMER_PAUSCHBETRAG,
		type Schaetzung,
		type SchaetzungEingaben
	} from '#lib/domain/steuerschaetzung.js';

	let {
		jahr,
		eingaben,
		s,
		meldung
	}: {
		jahr: number;
		eingaben: SchaetzungEingaben;
		s: Schaetzung;
		meldung: { fehler?: string; gespeichert?: boolean } | null;
	} = $props();

	const eur = (x: number) => formatEuro(Math.round(x * 100));
	const wert = (x: number) => (x ? formatBetrag(Math.round(x * 100)) : '');
	const feld = 'mt-1 w-full rounded-md border-stone-300 text-right tabular-nums';
	const prozent = (x: number) =>
		new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 }).format(x);
</script>

{#snippet betrag(name: keyof SchaetzungEingaben, label: string, hilfe = '')}
	<label class="block text-sm font-medium text-stone-700"
		>{label}<input
			{name}
			value={wert(eingaben[name] as number)}
			inputmode="decimal"
			placeholder="0,00"
			class={feld}
		/>{#if hilfe}<span class="mt-0.5 block text-xs font-normal text-stone-500">{hilfe}</span
			>{/if}</label
	>
{/snippet}

<!-- Standardmäßig zugeklappt; nach dem Speichern offen, damit das Ergebnis sichtbar bleibt -->
<details
	class="group rounded-lg bg-white p-4 shadow-sm md:p-6 print:break-before-page print:shadow-none"
	open={Boolean(meldung)}
>
	<summary class="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2 gap-y-1">
		<span class="text-sm text-stone-400 transition-transform group-open:rotate-90">▸</span>
		<h2 class="ueberschrift-abschnitt">Steuerschätzung {jahr}</h2>
		<InfoTipp
			text="Grobe Orientierung, wie viel Steuer auf das Jahr entfällt – mit deinen weiteren Einkünften. Keine Steuerberechnung: Kinderfreibeträge, Progressionsvorbehalt (z. B. Elterngeld), Verlustvorträge und Ähnliches fehlen."
		/>
		<span class="ml-auto text-base font-medium text-stone-700 tabular-nums"
			>{s.nachzahlung >= 0 ? 'Nachzahlung' : 'Erstattung'} ca. {eur(Math.abs(s.nachzahlung))}</span
		>
	</summary>
	{#if !s.tarifGenau}
		<p class="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-900">
			Für {jahr} ist kein Tarif hinterlegt – gerechnet wird mit dem Tarif {s.tarifJahr}.
		</p>
	{/if}

	<div class="mt-4 grid gap-6 lg:grid-cols-[1fr_22rem]">
		<form
			method="POST"
			action={aktion('schaetzung')}
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
			class="space-y-5"
		>
			<input type="hidden" name="jahr" value={jahr} />
			<div class="flex flex-wrap gap-6 text-sm">
				<fieldset class="flex gap-4">
					<legend class="sr-only">Veranlagung</legend>
					<label class="flex items-center gap-2"
						><input
							type="radio"
							name="veranlagung"
							value="einzel"
							checked={eingaben.veranlagung === 'einzel'}
						/> Einzelveranlagung</label
					>
					<label class="flex items-center gap-2"
						><input
							type="radio"
							name="veranlagung"
							value="zusammen"
							checked={eingaben.veranlagung === 'zusammen'}
						/> Zusammenveranlagung (Splitting)</label
					>
				</fieldset>
				<label class="flex items-center gap-2"
					>Kirchensteuer
					<select name="kirchensteuerSatz" class="rounded-md border-stone-300 text-sm">
						<option value="0" selected={eingaben.kirchensteuerSatz === 0}>keine</option>
						<option value="8" selected={eingaben.kirchensteuerSatz === 8}>8 % (BY, BW)</option>
						<option value="9" selected={eingaben.kirchensteuerSatz === 9}>9 %</option>
					</select>
				</label>
			</div>
			{#if eingaben.veranlagung === 'zusammen'}<p class="text-xs text-stone-500">
					Bei Zusammenveranlagung die Beträge beider Partner zusammen eintragen.
				</p>{/if}

			<fieldset class="grid gap-3 sm:grid-cols-3">
				<legend class="mb-2 text-base font-semibold">Arbeitnehmer</legend>
				{@render betrag('arbeitslohn', 'Bruttoarbeitslohn', 'Lohnsteuerbescheinigung Zeile 3')}
				{@render betrag(
					'werbungskosten',
					'Werbungskosten',
					`mind. Pauschbetrag ${ARBEITNEHMER_PAUSCHBETRAG} €`
				)}
				<span></span>
				{@render betrag('lohnsteuer', 'einbehaltene Lohnsteuer')}
				{@render betrag('soliEinbehalten', 'einbehaltener Soli')}
				{@render betrag('kirchensteuerEinbehalten', 'einbehaltene Kirchensteuer')}
			</fieldset>
			<fieldset class="grid gap-3 sm:grid-cols-3">
				<legend class="mb-2 text-base font-semibold">Weitere Einkünfte und Abzüge</legend>
				{@render betrag(
					'vermietung',
					'Vermietung (Überschuss)',
					'Mieten − Kosten − AfA; Verlust mit Minus'
				)}
				{@render betrag(
					'sonstigeEinkuenfte',
					'Sonstige Einkünfte',
					'z. B. Rente (steuerpflichtiger Teil)'
				)}
				{@render betrag('abzuege', 'Abzüge', 'Vorsorge, Sonderausgaben, außergew. Belastungen')}
				{@render betrag('vorauszahlungen', 'ESt-Vorauszahlungen', 'bereits ans Finanzamt gezahlt')}
				{@render betrag('hebesatz', 'Gewerbesteuer-Hebesatz (%)', 'deiner Gemeinde, z. B. 400–500')}
			</fieldset>
			<fieldset class="grid gap-3 sm:grid-cols-3">
				<legend class="mb-2 text-base font-semibold"
					>Kapitalerträge <span class="text-sm font-normal text-stone-500"
						>(separat, Abgeltungsteuer)</span
					></legend
				>
				{@render betrag('kapitalertraege', 'Kapitalerträge', 'Zinsen, Dividenden, Kursgewinne')}
				{@render betrag('kapitalsteuerEinbehalten', 'von der Bank einbehalten', 'KapESt + Soli')}
			</fieldset>
			<div class="flex justify-end">
				<button class="knopf-primaer">Speichern & neu berechnen</button>
			</div>
			{#if meldung?.fehler}<Hinweis
					art="fehler"
					text={meldung.fehler}
				/>{:else if meldung?.gespeichert}<Hinweis />{/if}
		</form>

		<div class="rounded-lg bg-stone-50 p-4 text-sm">
			<table class="w-full">
				<tbody>
					<tr
						><td class="py-1">Gewinn Gewerbe (EÜR)</td><td class="py-1 text-right tabular-nums"
							>{eur(s.gewinn)}</td
						></tr
					>
					{#if s.nichtselbstaendig}<tr
							><td class="py-1">Einkünfte Arbeitnehmer</td><td class="py-1 text-right tabular-nums"
								>{eur(s.nichtselbstaendig)}</td
							></tr
						>{/if}
					{#if eingaben.vermietung || eingaben.sonstigeEinkuenfte}<tr
							><td class="py-1">Vermietung + Sonstige</td><td class="py-1 text-right tabular-nums"
								>{eur(eingaben.vermietung + eingaben.sonstigeEinkuenfte)}</td
							></tr
						>{/if}
					<tr
						><td class="py-1">− Abzüge</td><td class="py-1 text-right tabular-nums"
							>{eur(-s.abzuege)}</td
						></tr
					>
					<tr class="border-t border-stone-300 font-medium"
						><td class="py-1">zu versteuerndes Einkommen</td><td
							class="py-1 text-right tabular-nums">{eur(s.zvE)}</td
						></tr
					>
					<tr
						><td class="py-1"
							>Einkommensteuer{#if s.anrechnungGewerbesteuer}<span
									class="block text-xs text-stone-500"
									>nach Anrechnung GewSt {eur(s.anrechnungGewerbesteuer)}</span
								>{/if}</td
						><td class="py-1 text-right tabular-nums">{eur(s.einkommensteuer)}</td></tr
					>
					<tr
						><td class="py-1">Solidaritätszuschlag</td><td class="py-1 text-right tabular-nums"
							>{eur(s.soli)}</td
						></tr
					>
					{#if eingaben.kirchensteuerSatz}<tr
							><td class="py-1">Kirchensteuer</td><td class="py-1 text-right tabular-nums"
								>{eur(s.kirchensteuer)}</td
							></tr
						>{/if}
					<tr class="border-t border-stone-300 font-medium"
						><td class="py-1">Steuer gesamt</td><td class="py-1 text-right tabular-nums"
							>{eur(s.steuerGesamt)}</td
						></tr
					>
					{#if s.einbehalten}<tr
							><td class="py-1">− bereits gezahlt/einbehalten</td><td
								class="py-1 text-right tabular-nums">{eur(-s.einbehalten)}</td
							></tr
						>{/if}
					<tr class="border-t-2 border-stone-800 text-base font-semibold">
						<td class="py-1"
							>{s.nachzahlung >= 0 ? 'voraussichtl. Nachzahlung' : 'voraussichtl. Erstattung'}</td
						>
						<td
							class="py-1 text-right tabular-nums {s.nachzahlung > 0
								? 'text-red-700'
								: 'text-teal-800'}">{eur(Math.abs(s.nachzahlung))}</td
						>
					</tr>
				</tbody>
			</table>
			<div class="mt-4 rounded-md bg-white p-3">
				<p class="font-medium">Davon entfallen auf dein Gewerbe ca. {eur(s.anteilGewerbe)}</p>
				<p class="mt-1 text-xs text-stone-500">
					= Mehrsteuer durch den Gewinn{s.gewerbesteuer
						? ` inkl. Gewerbesteuer ${eur(s.gewerbesteuer)}`
						: ''}
					({s.gewinn > 0 ? prozent(s.anteilGewerbe / s.gewinn) : '0 %'} vom Gewinn) – so viel solltest
					du zurücklegen. Durchschnittssteuersatz: {prozent(s.durchschnittssatz)}.
				</p>
				{#if !s.gewerbesteuer}<p class="mt-1 text-xs text-stone-500">
						Gewerbesteuer: keine, Gewinn unter dem Freibetrag von 24.500 €.
					</p>{/if}
			</div>
			{#if eingaben.kapitalertraege}
				<div class="mt-3 rounded-md bg-white p-3 text-xs text-stone-600">
					<p class="text-sm font-medium text-stone-800">Kapitalerträge (Abgeltungsteuer)</p>
					<p>
						steuerpflichtig nach Sparer-Pauschbetrag: {eur(s.kapital.basis)} → ca. {eur(
							s.kapital.steuer
						)} (25 % + Soli)
					</p>
					<p>
						einbehalten: {eur(s.kapital.einbehalten)} · {s.kapital.differenz > 0
							? `noch offen ca. ${eur(s.kapital.differenz)}`
							: `zu viel einbehalten ca. ${eur(-s.kapital.differenz)} – Erstattung über die Anlage KAP möglich`}
					</p>
				</div>
			{/if}
		</div>
	</div>
	<p class="mt-4 text-xs text-stone-500">
		Grundlagen (Stand 11/2026, ohne Gewähr): Tarif § 32a EStG {s.tarifJahr}, Solidaritätszuschlag
		mit Freigrenze und Milderungszone, Gewerbesteuer vereinfacht (Gewerbeertrag = Gewinn, Freibetrag
		24.500 €, Anrechnung bis 4-facher Messbetrag nach § 35 EStG), Sonderausgaben-Pauschbetrag 36/72
		€. Kapitalerträge laufen getrennt über die Abgeltungsteuer und erhöhen den Steuersatz auf die
		übrigen Einkünfte nicht.
	</p>
</details>
