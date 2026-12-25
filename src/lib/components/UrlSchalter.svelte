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

<label class="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm text-leise">
	<input
		type="checkbox"
		checked={an}
		onchange={umschalten}
		class="shrink-0 rounded border-linie-stark"
	/>
	{label}
</label>
