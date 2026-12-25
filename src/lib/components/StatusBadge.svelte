<script lang="ts">
	import type { Status as Aussehen } from '#lib/domain/status.js';
	import Status from './Status.svelte';

	/** Ältere Rechnungen aus rechenschaft */
	let {
		status,
		ueberfaellig = false,
		typ = 'rechnung'
	}: { status: string; ueberfaellig?: boolean; typ?: string } = $props();
	const STIL: Record<string, [string, Aussehen]> = {
		entwurf: ['Entwurf', ['ruht', 'stift']],
		offen: ['Offen', ['laeuft', 'ring']],
		ueberfaellig: ['Überfällig', ['rot', 'uhr']],
		bezahlt: ['Bezahlt', ['ruht', 'haken']],
		storniert: ['Storniert', ['ruht', 'durchgestrichen']],
		storno: ['Stornorechnung', ['ruht', 'durchgestrichen']]
	};
	const stil = $derived(
		STIL[typ === 'storno' ? 'storno' : ueberfaellig ? 'ueberfaellig' : status] ?? [
			status,
			['ruht', 'ring']
		]
	);
</script>

<Status text={stil[0]} status={stil[1]} />
