<script lang="ts">
	let { status }: { status: string } = $props();
	const STIL: Record<string, [string, string]> = {
		entwurf: ['Entwurf', 'bg-stone-100 text-stone-700'],
		offen: ['Offen', 'bg-sky-100 text-sky-800'],
		abgelaufen: ['Abgelaufen', 'bg-amber-100 text-amber-800'],
		angenommen: ['Angenommen', 'bg-teal-100 text-teal-800'],
		abgelehnt: ['Abgelehnt', 'bg-red-100 text-red-800']
	};
	const [text, klasse] = $derived(STIL[status] ?? [status, 'bg-stone-100']);
</script>

<span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap {klasse}"
	>{text}</span
>
