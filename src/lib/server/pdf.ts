import { randomBytes } from 'node:crypto';
import type { Browser } from 'playwright-core';
import { PDFDocument } from 'pdf-lib';
import { dev } from '$app/env';

/**
 * Basisadresse, unter der Chromium die Druckansicht abruft – direkt beim eigenen Server, nicht über
 * die Adresse der Anfrage (hinter `tailscale serve` oder einem Reverse-Proxy wäre die von hier aus
 * nicht erreichbar). Reihenfolge: INTERNE_URL → im Dev-Modus die tatsächliche Adresse des
 * Dev-Servers (setzt vite.config.ts) → Produktion 127.0.0.1:PORT.
 */
export function interneUrl(anfrage: URL) {
	const fest = process.env.INTERNE_URL || (dev ? process.env.RECHENSCHAFT_DEV_URL : undefined);
	if (fest) return fest.replace(/\/$/, '');
	return dev ? anfrage.origin : `http://127.0.0.1:${process.env.PORT ?? 3000}`;
}

// ------------------------------------------------------------------ Kurzlebige Druck-Tokens
// Chromium ruft die Druckansicht ohne Anmeldung auf; das Token erlaubt genau eine Rechnung für kurze Zeit.

const tokens = new Map<
	string,
	{
		rechnungId: number;
		firmaId: number;
		art: 'rechnung' | 'angebot' | 'notfallblatt';
		ablauf: number;
	}
>();

/** `art` trennt Rechnungen und Angebote (gleiche ids möglich). */
export function erzeugeDruckToken(
	rechnungId: number,
	firmaId: number,
	art: 'rechnung' | 'angebot' | 'notfallblatt' = 'rechnung'
) {
	const t = randomBytes(24).toString('base64url');
	tokens.set(t, { rechnungId, firmaId, art, ablauf: Date.now() + 120_000 });
	return t;
}

export function pruefeDruckToken(
	token: string | null,
	rechnungId: number,
	art: 'rechnung' | 'angebot' | 'notfallblatt' = 'rechnung'
) {
	if (!token) return null;
	const e = tokens.get(token);
	if (!e || e.ablauf < Date.now() || e.rechnungId !== rechnungId || e.art !== art) return null;
	return e.firmaId;
}

export function verwerfeDruckToken(token: string) {
	tokens.delete(token);
}

// ------------------------------------------------------------------ Browser
// Reihenfolge: CHROMIUM_PATH (Docker) → von Playwright installiertes Chromium → Edge/Chrome des Systems (Windows).

let browser: Promise<Browser> | null = null;
let schliessTimer: ReturnType<typeof setTimeout> | null = null;

async function starte(): Promise<Browser> {
	// Erst hier laden: Die Desktop-Hülle druckt selbst und liefert playwright-core nicht mit.
	const { chromium } = await import('playwright-core');
	const pfad = process.env.CHROMIUM_PATH;
	// Im Container: kein Sandbox-Prozess (läuft als eigener Nutzer) und /dev/shm ist klein
	if (pfad)
		return chromium.launch({
			executablePath: pfad,
			args: ['--no-sandbox', '--disable-dev-shm-usage']
		});
	const versuche = [
		() => chromium.launch(),
		() => chromium.launch({ channel: 'msedge' }),
		() => chromium.launch({ channel: 'chrome' })
	];
	let letzter: unknown;
	for (const v of versuche) {
		try {
			return await v();
		} catch (e) {
			letzter = e;
		}
	}
	throw new Error(
		'Kein Chromium-Browser für die PDF-Erzeugung gefunden. Setze CHROMIUM_PATH oder installiere Microsoft Edge/Google Chrome. ' +
			String(letzter)
	);
}

async function holeBrowser() {
	if (schliessTimer) clearTimeout(schliessTimer);
	browser ??= starte().catch((e) => {
		browser = null;
		throw e;
	});
	// Nach 2 Minuten ohne PDF wieder schließen – spart Arbeitsspeicher auf dem Miniserver.
	schliessTimer = setTimeout(async () => {
		const b = browser;
		browser = null;
		(await b)?.close().catch(() => {});
	}, 120_000);
	return browser;
}

/**
 * Die Desktop-Hülle (Electron) setzt beim Start einen eigenen Drucker: Er rendert die Druckansicht
 * mit der Chromium-Engine der App (`printToPDF`). Im Server-Betrieb bleibt es bei playwright.
 */
type Drucker = (url: string, opts: { hintergrund: boolean }) => Promise<Buffer>;
const desktopDrucker = () =>
	(globalThis as { __rechenschaftDrucker?: Drucker }).__rechenschaftDrucker;

export async function renderePdf(
	url: string,
	opts: { hintergrund?: boolean } = {}
): Promise<Buffer> {
	const drucker = desktopDrucker();
	if (drucker) return drucker(url, { hintergrund: opts.hintergrund ?? true });
	const b = await holeBrowser();
	const kontext = await b.newContext({
		extraHTTPHeaders: { 'x-forwarded-proto': new URL(url).protocol.replace(':', '') }
	});
	try {
		const seite = await kontext.newPage();
		const antwort = await seite.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });
		if (!antwort?.ok()) throw new Error(`Druckansicht nicht erreichbar (${antwort?.status()})`);
		await seite.evaluate(() => document.fonts.ready);
		return await seite.pdf({ preferCSSPageSize: true, printBackground: opts.hintergrund ?? true });
	} finally {
		await kontext.close();
	}
}

// ------------------------------------------------------------------ Nachbearbeitung

export async function seitenAnzahl(pdf: Buffer) {
	return (await PDFDocument.load(pdf)).getPageCount();
}

/** Legt die Seiten der Überlagerung (Seitenzahlen, Infoblock) über die Seiten des Hauptdokuments. */
export async function ueberlagere(haupt: Buffer, ueberlagerung: Buffer): Promise<Buffer> {
	const doc = await PDFDocument.load(haupt);
	const ueb = await PDFDocument.load(ueberlagerung);
	const anzahl = Math.min(doc.getPageCount(), ueb.getPageCount());
	const seiten = await doc.embedPdf(
		ueb,
		Array.from({ length: anzahl }, (_, i) => i)
	);
	seiten.forEach((s, i) => doc.getPage(i).drawPage(s, { x: 0, y: 0 }));
	return Buffer.from(await doc.save());
}

export async function setzeMetadaten(
	pdf: Buffer,
	m: { titel: string; autor: string; betreff?: string }
): Promise<Buffer> {
	const doc = await PDFDocument.load(pdf);
	doc.setTitle(m.titel, { showInWindowTitleBar: true });
	doc.setAuthor(m.autor);
	if (m.betreff) doc.setSubject(m.betreff);
	doc.setCreator('Rechenschaft');
	doc.setProducer('Rechenschaft (Chromium, pdf-lib)');
	doc.setLanguage('de-DE');
	return Buffer.from(await doc.save());
}
