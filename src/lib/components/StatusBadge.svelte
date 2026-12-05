<script lang="ts">
	let {
		status,
		ueberfaellig = false,
		typ = 'rechnung'
	}: { status: string; ueberfaellig?: boolean; typ?: string } = $props();
	const stil: Record<string, [string, string]> = {
		entwurf: ['Entwurf', 'bg-stone-100 text-stone-700'],
		offen: ['Offen', 'bg-sky-100 text-sky-800'],
		ueberfaellig: ['Überfällig', 'bg-amber-100 text-amber-900'],
		bezahlt: ['Bezahlt', 'bg-teal-100 text-teal-800'],
		storniert: ['Storniert', 'bg-stone-200 text-stone-600 line-through decoration-1'],
		storno: ['Stornorechnung', 'bg-rose-50 text-rose-800']
	};
	const [text, klasse] = $derived(
		stil[typ === 'storno' ? 'storno' : ueberfaellig ? 'ueberfaellig' : status] ?? [status, '']
	);
</script>

<span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap {klasse}"
	>{text}</span
>
