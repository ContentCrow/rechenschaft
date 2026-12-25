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
	const feld = 'mt-1 feld';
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
		<ul class="rounded bg-rot-hell p-3 text-sm text-rot" role="alert">
			{#each fehler as f (f)}<li>{f}</li>{/each}
		</ul>
	{/if}
	<label class="feld-label"
		>Firmenname<input
			name="firmenname"
			required
			value={werte.firmenname ?? ''}
			class={feld}
		/></label
	>
	<div class="grid gap-3 sm:grid-cols-2">
		<label class="feld-label"
			>Vorname<input name="inhaberVorname" value={werte.inhaberVorname ?? ''} class={feld} /></label
		>
		<label class="feld-label"
			>Nachname<input
				name="inhaberNachname"
				value={werte.inhaberNachname ?? ''}
				class={feld}
			/></label
		>
	</div>
	<label class="feld-label"
		>E-Mail (Anmeldename)
		{#if festeEmail}
			<input value={festeEmail} disabled class="{feld} bg-stone-100 text-leise" />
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
		<label class="feld-label"
			>Passwort<input
				name="passwort"
				type="password"
				required
				minlength={minPasswort}
				autocomplete="new-password"
				class={feld}
			/></label
		>
		<label class="feld-label"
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
	<p class="-mt-2 text-klein text-leise">
		Mindestens {minPasswort} Zeichen. Ein langer Satz ist sicherer als ein kurzes kompliziertes Wort.
	</p>
	<label class="feld-label sm:w-1/2"
		>Kleinunternehmer seit<input
			name="kleinunternehmerSeit"
			type="date"
			value={werte.kleinunternehmerSeit ?? ''}
			class={feld}
		/></label
	>
	<button disabled={sendet} class="knopf-primaer w-full">{sendet ? 'Bitte warten …' : knopf}</button
	>
</form>
