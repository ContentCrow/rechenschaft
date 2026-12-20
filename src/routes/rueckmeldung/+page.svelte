<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import Kopfzeile from '#lib/components/Kopfzeile.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import InfoTipp from '#lib/components/InfoTipp.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const fehler = $derived(data.art === 'fehler');
	const tabs = [
		{ art: 'fehler', label: 'Fehler melden', icon: 'kaefer' },
		{ art: 'vorschlag', label: 'Funktion vorschlagen', icon: 'gluehbirne' }
	];
	// Eingaben bleiben nach einem Fehlschlag stehen (zum erneuten Senden oder Speichern)
	const werte = $derived(
		form && 'werte' in form && form.werte?.art === data.art ? form.werte : null
	);
	let sendet = $state(false);
	const gesendet = $derived(form && 'gesendet' in form && form.gesendet === data.art);
	const karte = 'rounded-lg bg-white p-4 shadow-sm md:p-6';

	// Vorschau des eigenen Textes nach dem Filter, solange der Bereich offen ist
	let formular = $state<HTMLFormElement>();
	let vorschauOffen = $state(false);
	let eigenerText = $state<{ text: string; kontext: string } | null>(null);
	let takt: ReturnType<typeof setTimeout> | undefined;
	function aktualisiereVorschau(warten = 400) {
		if (!vorschauOffen) return;
		clearTimeout(takt);
		takt = setTimeout(async () => {
			if (!formular) return;
			const f = new FormData(formular);
			const antwort = await fetch(resolve('/rueckmeldung/vorschau'), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ text: f.get('text'), kontext: f.get('kontext') })
			}).catch(() => null);
			eigenerText = antwort?.ok ? await antwort.json() : null;
		}, warten);
	}
</script>

<svelte:head
	><title>{fehler ? 'Fehler melden' : 'Funktion vorschlagen'} · Rechenschaft</title></svelte:head
>

<Kopfzeile titel="Rückmeldung" />
<nav
	class="flex gap-1 overflow-x-auto border-b border-stone-200 bg-white px-2 whitespace-nowrap md:px-6"
	aria-label="Art der Rückmeldung"
>
	{#each tabs as t (t.art)}
		<a
			href={resolve(`rueckmeldung?art=${t.art}`)}
			class="flex items-center gap-2 border-b-2 px-3 py-3 text-sm {data.art === t.art
				? 'border-teal-700 font-medium text-teal-800'
				: 'border-transparent text-stone-600 hover:text-stone-900'}"
			aria-current={data.art === t.art ? 'page' : undefined}
			><Icon name={t.icon} klasse="size-4" />{t.label}</a
		>
	{/each}
</nav>

<main class="p-3 md:p-6">
	<div class="mx-auto max-w-3xl space-y-6">
		{#if gesendet}
			<section class={karte} role="status">
				<h2 class="flex items-center gap-2 ueberschrift-abschnitt">
					<Icon name="haken" klasse="size-5 text-teal-700" />Danke, wir haben es angenommen
				</h2>
				<p class="mt-2 text-normal">
					{fehler
						? 'Deine Fehlermeldung geht jetzt per E-Mail an das Projekt. Wir schauen sie uns an; wenn du eine E-Mail-Adresse angegeben hast, melden wir uns bei Rückfragen.'
						: 'Dein Vorschlag geht jetzt per E-Mail an das Projekt. Wir lesen jeden Vorschlag; wenn du eine E-Mail-Adresse angegeben hast, melden wir uns bei Rückfragen.'}
				</p>
				<a href={resolve(`rueckmeldung?art=${data.art}`)} class="mt-4 knopf-sekundaer"
					>Noch eine Rückmeldung</a
				>
			</section>
		{:else}
			<form
				method="POST"
				action="?/senden&art={data.art}"
				class="{karte} space-y-4"
				bind:this={formular}
				oninput={() => aktualisiereVorschau()}
				use:enhance={() => {
					sendet = true;
					return async ({ update }) => {
						await update({ reset: false });
						sendet = false;
					};
				}}
			>
				<input type="hidden" name="art" value={data.art} />
				<input type="hidden" name="id" value={werte?.id ?? data.meldungId} />
				<!-- Gesendet wird genau der Protokollstand, den die Vorschau zeigt -->
				<input type="hidden" name="bis" value={data.vorschau?.bis ?? 0} />
				<h2 class="flex items-center gap-1 ueberschrift-abschnitt">
					{fehler ? 'Fehler melden' : 'Funktion vorschlagen'}
					<InfoTipp
						text={fehler
							? 'Die Meldung geht verschlüsselt an rechenschaft.org und von dort per E-Mail an das Projekt. Sie wird nirgends veröffentlicht.'
							: 'Der Vorschlag geht an rechenschaft.org und von dort per E-Mail an das Projekt. Wir lesen jeden Vorschlag.'}
					/>
				</h2>

				<label class="block">
					<span class="feld-label"
						>{fehler ? 'Was ist passiert?' : 'Was fehlt dir in Rechenschaft?'}</span
					>
					<textarea
						name="text"
						rows="5"
						required
						minlength="10"
						maxlength={data.grenzen.text}
						class="mt-1 feld"
						placeholder={fehler
							? 'z. B. Beim Abschließen einer Rechnung erscheint „Fehler 500“.'
							: 'z. B. Wiederkehrende Rechnungen, die jeden Monat automatisch entstehen.'}
						value={werte?.text ?? ''}></textarea>
				</label>
				<label class="block">
					<span class="feld-label"
						>{fehler ? 'Was hast du davor gemacht?' : 'Wofür brauchst du es?'}
						<span class="font-normal text-stone-500">(freiwillig)</span></span
					>
					<textarea
						name="kontext"
						rows="3"
						maxlength={data.grenzen.kontext}
						class="mt-1 feld"
						placeholder={fehler
							? 'Schritte, damit wir den Fehler nachstellen können'
							: 'Wie arbeitest du heute ohne die Funktion?'}
						value={werte?.kontext ?? ''}></textarea>
				</label>
				<label class="block">
					<span class="feld-label"
						>E-Mail für Rückfragen <span class="font-normal text-stone-500">(freiwillig)</span
						></span
					>
					<input
						type="email"
						name="kontakt"
						maxlength={data.grenzen.kontakt}
						autocomplete="email"
						class="mt-1 feld md:max-w-sm"
						value={werte?.kontakt ?? ''}
					/>
				</label>

				{#if fehler && data.vorschau}
					<div class="rounded-md border border-stone-200 p-3">
						<label class="flex items-start gap-2 text-sm">
							<input
								type="checkbox"
								name="mitDaten"
								checked={werte ? werte.mitDaten : true}
								class="mt-0.5 rounded border-stone-300"
							/>
							<span>
								<strong>Fehlerprotokoll und Systemdaten mitsenden</strong>
								<span class="block text-stone-600">
									{data.vorschau.eintraege
										? `${data.vorschau.eintraege} ${data.vorschau.eintraege === 1 ? 'Eintrag' : 'Einträge'} aus den letzten 30 Tagen`
										: 'Keine Einträge in den letzten 30 Tagen'} · App-Version, Betriebssystem, Datenbank-Stand
								</span>
							</span>
						</label>
						<details class="mt-2 text-sm">
							<summary class="cursor-pointer text-teal-700 hover:underline"
								>Protokoll und Systemdaten ansehen</summary
							>
							<p class="mt-2 text-hinweis">
								Fehlertexte können einzelne Angaben enthalten, die der Filter nicht erkennt (z. B.
								einen Betrag). Sieh das Protokoll kurz durch oder entferne den Haken.
							</p>
							<dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
								{#each Object.entries(data.vorschau.system) as [k, v] (k)}
									<dt class="text-stone-500">{k}</dt>
									<dd class="break-all text-stone-800">{v}</dd>
								{/each}
							</dl>
							<pre
								class="mt-3 max-h-80 overflow-auto rounded-md bg-stone-100 p-3 text-xs whitespace-pre-wrap text-stone-800">{data
									.vorschau.protokoll || 'Das Fehlerprotokoll ist leer.'}</pre>
						</details>
					</div>
				{/if}

				<div class="rounded-md border border-stone-200 p-3 text-sm">
					<p class="text-stone-700">
						<strong>Bitte prüfe deinen Text und entferne vertrauliche Angaben.</strong>
						Bekannte Namen, Anschriften, Kontakt-, Steuer- und Bankdaten ersetzt Rechenschaft vor dem
						Senden. Was der Filter nicht kennt, zum Beispiel neue Namen oder Beträge, bleibt stehen. Rechnungen
						und Belege werden nicht angehängt.
					</p>
					<details
						class="mt-2"
						ontoggle={(e) => {
							vorschauOffen = e.currentTarget.open;
							aktualisiereVorschau(0);
						}}
					>
						<summary class="cursor-pointer text-teal-700 hover:underline"
							>Meinen Text so ansehen, wie er gesendet wird</summary
						>
						<div
							class="mt-2 max-h-60 space-y-2 overflow-auto rounded-md bg-stone-100 p-3 whitespace-pre-wrap text-stone-800"
							aria-live="polite"
						>
							{#if eigenerText?.text || eigenerText?.kontext}
								{#if eigenerText.text}<p>{eigenerText.text}</p>{/if}
								{#if eigenerText.kontext}<p>{eigenerText.kontext}</p>{/if}
							{:else}<p class="text-stone-500">Noch kein Text eingegeben.</p>{/if}
						</div>
					</details>
				</div>

				<div class="flex flex-wrap items-center gap-3">
					<button class="knopf-primaer" disabled={sendet}>
						{sendet ? 'Wird gesendet …' : fehler ? 'Fehlermeldung senden' : 'Vorschlag senden'}
					</button>
					{#if form && 'fehler' in form && form.fehler && !('nichtGesendet' in form)}
						<Hinweis art="fehler" text={form.fehler} />
					{/if}
				</div>
			</form>

			{#if form && 'nichtGesendet' in form && form.nichtGesendet && werte}
				<section class="{karte} space-y-3 border-l-4 border-red-600" role="alert">
					<h2 class="ueberschrift-klein">Nicht gesendet</h2>
					<p class="text-normal">{form.fehler}</p>
					<p class="text-normal">
						Du kannst es gleich noch einmal versuchen oder die Meldung als Datei speichern und
						selbst per E-Mail an
						<strong class="select-all">{data.email}</strong> schicken.
					</p>
					<!-- Eigenes Formular ohne enhance: Die Antwort ist ein Download -->
					<form method="POST" action="/rueckmeldung/datei">
						<input type="hidden" name="art" value={werte.art} />
						<input type="hidden" name="id" value={werte.id} />
						<input type="hidden" name="bis" value={data.vorschau?.bis ?? 0} />
						<input type="hidden" name="text" value={werte.text} />
						<input type="hidden" name="kontext" value={werte.kontext} />
						<input type="hidden" name="kontakt" value={werte.kontakt} />
						{#if werte.mitDaten}<input type="hidden" name="mitDaten" value="on" />{/if}
						<button class="knopf-sekundaer"
							><Icon name="datei" klasse="size-4" />Als Datei speichern</button
						>
					</form>
				</section>
			{/if}
		{/if}
	</div>
</main>
