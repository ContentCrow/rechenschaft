<script lang="ts">
	import type { ERechnung, ERechnungPartei } from '#lib/domain/erechnung.js';
	import { formatDatum } from '#lib/domain/datum.js';

	/** Lesbare Darstellung einer E-Rechnung (Lesehilfe – maßgeblich ist das archivierte Original). */
	let { r }: { r: ERechnung } = $props();

	const geld = (cent: number | null) => {
		if (cent === null) return '–';
		try {
			return new Intl.NumberFormat('de-DE', {
				style: 'currency',
				currency: r.waehrung || 'EUR'
			}).format(cent / 100);
		} catch {
			return `${(cent / 100).toFixed(2).replace('.', ',')} ${r.waehrung}`;
		}
	};
	const prozent = (hs: number | null) =>
		hs === null ? '' : `${new Intl.NumberFormat('de-DE').format(hs / 100)} %`;
	const datum = (d: string | null) => (d ? formatDatum(d) : '–');
	/** Häufige Einheiten-Codes (UN/ECE Rec. 20/21) */
	const EINHEIT: Record<string, string> = {
		C62: 'Stk.',
		H87: 'Stk.',
		XPP: 'Stk.',
		EA: 'Stk.',
		HUR: 'Std.',
		MIN: 'Min.',
		DAY: 'Tag',
		WEE: 'Woche',
		MON: 'Monat',
		ANN: 'Jahr',
		KGM: 'kg',
		MTR: 'm',
		LTR: 'l',
		LS: 'pauschal',
		E48: 'Leistung'
	};
	const adresse = (p: ERechnungPartei) =>
		[p.strasse, [p.plz, p.ort].filter(Boolean).join(' '), p.land && p.land !== 'DE' ? p.land : '']
			.filter(Boolean)
			.join(', ');
</script>

{#snippet partei(titel: string, p: ERechnungPartei)}
	<div class="min-w-0">
		<p class="text-hinweis font-semibold">{titel}</p>
		<p class="font-semibold">{p.name || '–'}</p>
		{#if adresse(p)}<p class="text-leise">{adresse(p)}</p>{/if}
		{#if p.ustId}<p class="text-leise">USt-IdNr. {p.ustId}</p>{/if}
		{#if p.email}<p class="truncate text-leise">{p.email}</p>{/if}
	</div>
{/snippet}

<div class="space-y-4 blatt p-4 text-sm">
	<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
		<h3 class="ueberschrift-klein">
			{r.art === 'gutschrift' ? 'Gutschrift' : 'Rechnung'}
			{r.nummer}
		</h3>
		<span class="rounded-full bg-stein px-2 py-0.5 text-klein text-leise"
			>{r.profilName} · {r.syntax === 'UBL' ? 'UBL' : 'UN/CEFACT CII'}</span
		>
	</div>

	{#each r.hinweise as h (h)}
		<p class="rounded-md bg-klaeren-hell px-3 py-2 text-klaeren">⚠ {h}</p>
	{/each}

	<div class="grid gap-4 sm:grid-cols-2">
		{@render partei('Rechnungssteller', r.verkaeufer)}
		{@render partei('Empfänger', r.kaeufer)}
	</div>

	<dl class="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
		<div>
			<dt class="text-hinweis">Rechnungsdatum</dt>
			<dd class="tabular-nums">{datum(r.datum)}</dd>
		</div>
		<div>
			<dt class="text-hinweis">Fällig</dt>
			<dd class="tabular-nums">{datum(r.faelligAm)}</dd>
		</div>
		{#if r.leistungVon || r.leistungBis}
			<div>
				<dt class="text-hinweis">Leistungszeitraum</dt>
				<dd class="tabular-nums">{datum(r.leistungVon)} – {datum(r.leistungBis)}</dd>
			</div>
		{/if}
		{#if r.kaeuferReferenz}
			<div>
				<dt class="text-hinweis">Käuferreferenz</dt>
				<dd class="truncate">{r.kaeuferReferenz}</dd>
			</div>
		{/if}
	</dl>

	{#if r.positionen.length}
		<div class="overflow-x-auto">
			<table class="kontotabelle">
				<thead class="text-klein text-leise">
					<tr class="border-b border-linie">
						<th class="py-1 pr-2 text-left font-semibold">Pos.</th>
						<th class="py-1 pr-2 text-left font-semibold">Bezeichnung</th>
						<th class="py-1 pr-2 text-right font-semibold">Menge</th>
						<th class="py-1 pr-2 text-right font-semibold">Einzelpreis</th>
						<th class="py-1 pr-2 text-right font-semibold">USt</th>
						<th class="py-1 text-right font-semibold">Netto</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-linie">
					{#each r.positionen as p, i (i)}
						<tr class="align-top">
							<td class="py-1.5 pr-2 text-leise">{p.nr}</td>
							<td class="py-1.5 pr-2"
								>{p.bezeichnung}{#if p.beschreibung && p.beschreibung !== p.bezeichnung}<span
										class="block text-klein text-leise">{p.beschreibung}</span
									>{/if}</td
							>
							<td class="py-1.5 pr-2 text-right whitespace-nowrap tabular-nums"
								>{p.menge.replace('.', ',')} {EINHEIT[p.einheit] ?? p.einheit}</td
							>
							<td class="py-1.5 pr-2 text-right whitespace-nowrap tabular-nums"
								>{geld(p.preisCent)}</td
							>
							<td class="py-1.5 pr-2 text-right whitespace-nowrap tabular-nums"
								>{prozent(p.satzHs)}</td
							>
							<td class="py-1.5 text-right whitespace-nowrap tabular-nums">{geld(p.nettoCent)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	<div class="ml-auto max-w-xs space-y-0.5 tabular-nums">
		<p class="flex justify-between gap-4"><span>Netto</span><span>{geld(r.nettoCent)}</span></p>
		{#each r.steuern as s, i (i)}
			<p class="flex justify-between gap-4 text-leise">
				<span>USt {prozent(s.satzHs)} auf {geld(s.basisCent)}</span><span>{geld(s.betragCent)}</span
				>
			</p>
		{/each}
		<p class="flex justify-between gap-4 border-t border-linie pt-1 font-semibold">
			<span>Brutto</span><span
				class:endsumme={r.zahlbetragCent === null || r.zahlbetragCent === r.bruttoCent}
				>{geld(r.bruttoCent)}</span
			>
		</p>
		{#if r.vorauszahlungCent}
			<p class="flex justify-between gap-4 text-leise">
				<span>bereits gezahlt</span><span>−{geld(r.vorauszahlungCent)}</span>
			</p>
		{/if}
		{#if r.zahlbetragCent !== null && r.zahlbetragCent !== r.bruttoCent}
			<p class="flex justify-between gap-4 font-semibold">
				<span>Zahlbetrag</span><span class="endsumme">{geld(r.zahlbetragCent)}</span>
			</p>
		{/if}
	</div>

	{#if r.ibans.length || r.zahlungsbedingungen}
		<div>
			<p class="text-hinweis font-semibold">Zahlung</p>
			{#each r.ibans as iban (iban)}<p class="tabular-nums">
					IBAN {iban.replace(/(.{4})/g, '$1 ').trim()}
				</p>{/each}
			{#if r.zahlungsbedingungen}<p class="whitespace-pre-line text-leise">
					{r.zahlungsbedingungen}
				</p>{/if}
		</div>
	{/if}

	{#if r.bemerkungen.length}
		<div>
			<p class="text-hinweis font-semibold">Bemerkungen</p>
			{#each r.bemerkungen as b, i (i)}<p class="whitespace-pre-line text-leise">{b}</p>{/each}
		</div>
	{/if}
</div>
