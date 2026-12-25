<script lang="ts">
	import type { Status as Aussehen } from '#lib/domain/status.js';
	import Status from './Status.svelte';

	let { status }: { status: string } = $props();
	const STIL: Record<string, [string, Aussehen]> = {
		entwurf: ['Entwurf', ['ruht', 'stift']],
		offen: ['Offen', ['laeuft', 'ring']],
		abgelaufen: ['Abgelaufen', ['klaeren', 'uhr']],
		angenommen: ['Angenommen', ['ruht', 'haken']],
		abgelehnt: ['Abgelehnt', ['ruht', 'durchgestrichen']]
	};
	const stil = $derived(STIL[status] ?? [status, ['ruht', 'ring']]);
</script>

<Status text={stil[0]} status={stil[1]} />
