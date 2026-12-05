<script lang="ts">
	import { enhance } from '$app/forms';

	/** Formular für einen neuen eigenen Zugang (Aktivierung per Link oder freie Registrierung). */
	let {
		werte = {},
		festeEmail = null,
		minPasswort,
		knopf,
		fehler = []
	}: {
		werte?: Partial<
			Record<
				'firmenname' | 'inhaberVorname' | 'inhaberNachname' | 'email' | 'kleinunternehmerSeit',
				string
			>
		>;
		festeEmail?: string | null;
		minPasswort: number;
		knopf: string;
		fehler?: string[];
	} = $props();
	const feld = 'mt-1 w-full rounded-md border-stone-300';
	let sendet = $state(false);
</script>

<form
	method="POST"
	use:enhance={() => {
		sendet = true;
		return async ({ update }) => {
			await update({ reset: false });
			sendet = false;
		};
	}}
	class="space-y-4"
>
	{#if fehler.length}
		<ul class="rounded bg-red-50 p-3 text-sm text-red-700" role="alert">
			{#each fehler as f (f)}<li>{f}</li>{/each}
		</ul>
	{/if}
	<label class="block text-sm font-medium text-stone-700"
		>Firmenname<input
			name="firmenname"
			required
			value={werte.firmenname ?? ''}
			class={feld}
		/></label
	>
	<div class="grid gap-3 sm:grid-cols-2">
		<label class="block text-sm font-medium text-stone-700"
			>Vorname<input name="inhaberVorname" value={werte.inhaberVorname ?? ''} class={feld} /></label
		>
		<label class="block text-sm font-medium text-stone-700"
			>Nachname<input
				name="inhaberNachname"
				value={werte.inhaberNachname ?? ''}
				class={feld}
			/></label
		>
	</div>
	<label class="block text-sm font-medium text-stone-700"
		>E-Mail (Anmeldename)
		{#if festeEmail}
			<input value={festeEmail} disabled class="{feld} bg-stone-100 text-stone-600" />
		{:else}
			<input
				name="email"
				type="email"
				required
				autocomplete="username"
				value={werte.email ?? ''}
				class={feld}
			/>
		{/if}
	</label>
	<div class="grid gap-3 sm:grid-cols-2">
		<label class="block text-sm font-medium text-stone-700"
			>Passwort<input
				name="passwort"
				type="password"
				required
				minlength={minPasswort}
				autocomplete="new-password"
				class={feld}
			/></label
		>
		<label class="block text-sm font-medium text-stone-700"
			>Wiederholen<input
				name="passwort2"
				type="password"
				required
				minlength={minPasswort}
				autocomplete="new-password"
				class={feld}
			/></label
		>
	</div>
	<p class="-mt-2 text-xs text-stone-500">
		Mindestens {minPasswort} Zeichen. Ein langer Satz ist sicherer als ein kurzes kompliziertes Wort.
	</p>
	<label class="block text-sm font-medium text-stone-700 sm:w-1/2"
		>Kleinunternehmer seit<input
			name="kleinunternehmerSeit"
			type="date"
			value={werte.kleinunternehmerSeit ?? ''}
			class={feld}
		/></label
	>
	<button
		disabled={sendet}
		class="w-full rounded-md bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-50"
		>{sendet ? 'Bitte warten …' : knopf}</button
	>
</form>
