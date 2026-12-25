<script lang="ts">
	import { formatDatum } from '#lib/domain/datum.js';
	import { formatDauer } from '#lib/domain/zeit.js';

	/** Stand des Zeitkontingents im aktuellen Abrechnungszeitraum. */
	let {
		stand,
		kompakt = false
	}: {
		stand: {
			kontingent: number | null;
			verbraucht: number;
			rest: number | null;
			von: string;
			bis: string | null;
		};
		kompakt?: boolean;
	} = $props();
	const anteil = $derived(
		stand.kontingent ? Math.min(100, Math.round((stand.verbraucht / stand.kontingent) * 100)) : 0
	);
	const ueber = $derived(stand.rest !== null && stand.rest < 0);
</script>

{#if kompakt}
	{#if stand.kontingent}
		<span
			class="tabular-nums {ueber ? 'font-semibold text-rot' : 'text-leise'}"
			title="Zeitkontingent {formatDatum(stand.von)}–{stand.bis ? formatDatum(stand.bis) : 'offen'}"
			>Kontingent · {ueber
				? `${formatDauer(-stand.rest!)} überzogen`
				: `${formatDauer(stand.rest)} übrig`}</span
		>
	{/if}
{:else}
	<div class="text-sm">
		<p class="flex flex-wrap items-baseline gap-x-2">
			<span class="font-semibold"
				>Zeitraum {formatDatum(stand.von)} – {stand.bis ? formatDatum(stand.bis) : 'offen'}</span
			>
			<span class="text-leise tabular-nums"
				>{formatDauer(stand.verbraucht)}{stand.kontingent
					? ` von ${formatDauer(stand.kontingent)} Std.`
					: ' Std. erfasst'}</span
			>
			{#if stand.rest !== null}<span
					class="ml-auto font-semibold tabular-nums {ueber ? 'text-rot' : 'text-teal-800'}"
					>{ueber
						? `${formatDauer(-stand.rest)} überzogen`
						: `${formatDauer(stand.rest)} übrig`}</span
				>{/if}
		</p>
		{#if stand.kontingent}
			<div class="mt-1 h-2 overflow-hidden rounded-full bg-linie" aria-hidden="true">
				<div class="h-full {ueber ? 'bg-rot' : 'bg-teal-700'}" style="width: {anteil}%"></div>
			</div>
		{/if}
	</div>
{/if}
