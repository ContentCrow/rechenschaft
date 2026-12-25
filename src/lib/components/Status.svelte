<script lang="ts">
	import type { Status, Statusart } from '#lib/domain/status.js';
	import Icon from './Icon.svelte';

	/** Stand eines Vorgangs als Zeichen und Wort; ein Schild, kein Knopf */
	let { text, status }: { text: string; status: Status } = $props();
	const FARBE: Record<Statusart, string> = {
		laeuft: 'bg-teal-100 text-teal-800',
		ruht: 'bg-stein text-stein-text',
		klaeren: 'bg-klaeren-hell text-klaeren',
		rot: 'bg-rot-hell text-rot'
	};
</script>

<span
	class="inline-flex h-[22px] items-center gap-[5px] rounded-full px-[9px] align-middle text-klein font-semibold whitespace-nowrap {FARBE[
		status[0]
	]}"><Icon name={status[1]} klasse="size-3.5 shrink-0" />{text}</span
>
