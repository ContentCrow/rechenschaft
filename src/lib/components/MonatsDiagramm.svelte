<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import { MONATSNAMEN, type MonatsWert } from '#lib/domain/dashboard.js';
	import { formatEuro } from '#lib/domain/geld.js';

	/**
	 * Einnahmen und Ausgaben je Monat als gruppierte Säulen. Die Monate des gewählten Zeitraums
	 * sind hinterlegt; ein Klick auf einen Monat wählt ihn als Zeitraum.
	 */
	let {
		werte,
		jahr,
		markiert,
		monatsLink
	}: {
		werte: MonatsWert[];
		jahr: number;
		markiert: number[];
		monatsLink: (monat: number) => ResolvedPathname;
	} = $props();

	// Paar geprüft (Farbsehschwäche, Kontrast): Einnahmen Teal, Ausgaben Ocker, je hell und dunkel
	const FARBE = { einnahmen: 'var(--color-teal-700)', ausgaben: 'var(--color-reihe-2)' };

	let breite = $state(640);
	const hoehe = 220;
	const rand = { oben: 12, rechts: 8, unten: 26, links: 84 };
	const plotB = $derived(Math.max(120, breite - rand.links - rand.rechts));
	const plotH = hoehe - rand.oben - rand.unten;
	const band = $derived(plotB / 12);
	const saeule = $derived(Math.max(4, Math.min(24, (band - 10) / 2)));

	/** Glatte Achsenschritte (1, 2, 2,5, 5 × 10ⁿ). */
	const achse = $derived.by(() => {
		const max = Math.max(0, ...werte.flatMap((w) => [w.einnahmen, w.ausgaben]));
		if (max === 0) return { max: 100_00, schritte: [0, 50_00, 100_00] };
		const roh = max / 4;
		const p = 10 ** Math.floor(Math.log10(roh));
		const schritt = [1, 2, 2.5, 5, 10].map((f) => f * p).find((s) => s >= roh)!;
		const obergrenze = Math.ceil(max / schritt) * schritt;
		const schritte = [];
		for (let v = 0; v <= obergrenze + 1; v += schritt) schritte.push(v);
		return { max: obergrenze, schritte };
	});
	const y = (v: number) => rand.oben + plotH - (Math.max(0, v) / achse.max) * plotH;
	const euroKurz = (cent: number) =>
		new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(cent / 100) + ' €';

	/** Säule mit 4px-Rundung oben, eckig an der Grundlinie. */
	function saeulePfad(x: number, wert: number) {
		const unten = y(0);
		const oben = y(wert);
		const h = unten - oben;
		if (h <= 0) return '';
		const r = Math.min(4, h, saeule / 2);
		return `M${x},${unten} V${oben + r} Q${x},${oben} ${x + r},${oben} H${x + saeule - r} Q${x + saeule},${oben} ${x + saeule},${oben + r} V${unten} Z`;
	}

	let aktiv = $state<number | null>(null);
	const kurz = MONATSNAMEN.map((m) => m.slice(0, 3));
</script>

<div class="space-y-2">
	<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-klein text-leise">
		<span class="inline-flex items-center gap-1.5"
			><svg width="10" height="10" aria-hidden="true"
				><rect width="10" height="10" rx="2" fill={FARBE.einnahmen} /></svg
			>Einnahmen</span
		>
		<span class="inline-flex items-center gap-1.5"
			><svg width="10" height="10" aria-hidden="true"
				><rect width="10" height="10" rx="2" fill={FARBE.ausgaben} /></svg
			>Ausgaben</span
		>
	</div>

	<div class="relative min-w-0" bind:clientWidth={breite}>
		<svg
			width={breite}
			viewBox="0 0 {breite} {hoehe}"
			height={hoehe}
			role="img"
			aria-label="Einnahmen und Ausgaben je Monat {jahr}"
			class="block w-full"
		>
			<!-- markierter Zeitraum -->
			{#each markiert as m (m)}
				<rect
					x={rand.links + (m - 1) * band}
					y={rand.oben}
					width={band}
					height={plotH}
					class="fill-teal-50"
				/>
			{/each}
			<!-- Raster und Achse -->
			{#each achse.schritte as s (s)}
				<line
					x1={rand.links}
					x2={rand.links + plotB}
					y1={y(s)}
					y2={y(s)}
					class="stroke-linie"
					stroke-width="1"
				/>
				<text
					x={rand.links - 8}
					y={y(s)}
					dy="0.35em"
					text-anchor="end"
					class="fill-leise text-klein tabular-nums">{euroKurz(s)}</text
				>
			{/each}
			{#each werte as w, i (w.monat)}
				{@const x0 = rand.links + i * band + (band - 2 * saeule - 2) / 2}
				<path d={saeulePfad(x0, w.einnahmen)} fill={FARBE.einnahmen} />
				<path d={saeulePfad(x0 + saeule + 2, w.ausgaben)} fill={FARBE.ausgaben} />
				<text
					x={rand.links + i * band + band / 2}
					y={hoehe - 8}
					text-anchor="middle"
					class="text-klein {markiert.includes(w.monat)
						? 'fill-stone-800 font-medium'
						: 'fill-leise'}">{band < 34 ? kurz[i].slice(0, 1) : kurz[i]}</text
				>
				<!-- Trefferfläche: ganzer Monat, auch per Tastatur -->
				<a
					href={monatsLink(w.monat)}
					data-sveltekit-reset="false"
					aria-label="{MONATSNAMEN[i]} {jahr}: Einnahmen {formatEuro(
						w.einnahmen
					)}, Ausgaben {formatEuro(w.ausgaben)}, Gewinn {formatEuro(w.gewinn)}"
					onpointerenter={() => (aktiv = i)}
					onpointerleave={() => (aktiv = null)}
					onfocus={() => (aktiv = i)}
					onblur={() => (aktiv = null)}
				>
					<rect
						x={rand.links + i * band}
						y={rand.oben}
						width={band}
						height={plotH + rand.unten}
						fill="transparent"
						class="cursor-pointer {aktiv === i ? 'fill-stone-900/5' : ''}"
					/>
				</a>
			{/each}
			<line
				x1={rand.links}
				x2={rand.links + plotB}
				y1={y(0)}
				y2={y(0)}
				class="stroke-linie-stark"
				stroke-width="1"
			/>
		</svg>

		{#if aktiv !== null}
			{@const w = werte[aktiv]}
			{@const links = rand.links + aktiv * band + band / 2}
			<div
				class="pointer-events-none absolute top-1 z-10 tooltip"
				style="left: {Math.min(Math.max(links, 80), breite - 80)}px; transform: translateX(-50%)"
				role="tooltip"
			>
				<p class="mb-1 text-stone-300">{MONATSNAMEN[aktiv]} {jahr}</p>
				<p class="flex items-center gap-2">
					<span class="h-0.5 w-3" style="background: var(--color-teal-400)"></span>
					<strong class="tabular-nums">{formatEuro(w.einnahmen)}</strong>
					<span class="text-stone-300">Einnahmen</span>
				</p>
				<p class="flex items-center gap-2">
					<span class="h-0.5 w-3" style="background: {FARBE.ausgaben}"></span>
					<strong class="tabular-nums">{formatEuro(w.ausgaben)}</strong>
					<span class="text-stone-300">Ausgaben</span>
				</p>
				<p class="mt-1 flex items-center gap-2 border-t border-stone-600 pt-1">
					<span class="w-3"></span>
					<strong class="tabular-nums">{formatEuro(w.gewinn)}</strong>
					<span class="text-stone-300">Gewinn</span>
				</p>
			</div>
		{/if}
	</div>

	<details class="text-sm">
		<summary class="cursor-pointer text-hinweis">Als Tabelle</summary>
		<div class="overflow-x-auto">
			<table
				class="mt-2 kontotabelle [&_td:not(:first-child)]:text-right [&_th:not(:first-child)]:text-right"
			>
				<thead class="text-klein text-leise">
					<tr
						><th class="py-1 text-left font-medium">Monat</th><th class="font-medium">Einnahmen</th
						><th class="font-medium">Ausgaben</th><th class="font-medium">Gewinn</th></tr
					>
				</thead>
				<tbody class="divide-y divide-linie">
					{#each werte as w, i (w.monat)}
						<tr class={markiert.includes(w.monat) ? 'zeile-gewaehlt font-medium' : ''}>
							<td class="py-1 text-left">{MONATSNAMEN[i]}</td>
							<td>{formatEuro(w.einnahmen)}</td>
							<td>{formatEuro(w.ausgaben)}</td>
							<td>{formatEuro(w.gewinn)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
</div>
