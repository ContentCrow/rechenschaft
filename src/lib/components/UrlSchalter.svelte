<script lang="ts">
	import { setzeQuery } from '#lib/navigation.js';
	import { page } from '$app/state';

	/** Checkbox, die einen URL-Parameter setzt (z. B. archiv=1) und alle anderen behält. */
	let { name, label }: { name: string; label: string } = $props();
	const an = $derived(page.url.searchParams.get(name) === '1');
	function umschalten() {
		setzeQuery({ [name]: an ? null : '1' });
	}
</script>

<label class="flex items-center gap-2 text-sm text-stone-600">
	<input type="checkbox" checked={an} onchange={umschalten} class="rounded border-stone-300" />
	{label}
</label>
