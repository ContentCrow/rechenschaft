/**
 * Brücke zwischen Seite und Hauptprozess (läuft isoliert in der Sandbox).
 *
 * Auf app:// speichert Chromium keine Cookies, document.cookie bleibt leer. Thema und Menübreite
 * liest und setzt die Seite deshalb über diese Brücke im Cookie-Speicher des Hauptprozesses
 * (src/lib/keks.ts). Der Hauptprozess gibt nur freigegebene Cookies heraus, nie die Sitzung.
 * Außerdem: Anwendungspasswort verwalten (src/lib/components/AnwendungsPasswort.svelte).
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rechenschaftDesktop', {
	kekse: () => ipcRenderer.sendSync('kekse:lesen'),
	setzeKeks: (zeile) => ipcRenderer.sendSync('kekse:setzen', String(zeile)),
	// Einstellungen → Konto & Daten: Anwendungspasswort
	passwort: {
		status: () => ipcRenderer.invoke('passwort:status'),
		setzen: (alt, neu) =>
			ipcRenderer.invoke('passwort:setzen', { alt: String(alt ?? ''), neu: String(neu) }),
		entfernen: (alt) => ipcRenderer.invoke('passwort:entfernen', { alt: String(alt) })
	},
	// Ordner über den Systemdialog wählen (Übernahme der bisherigen Daten)
	waehleOrdner: (titel) => ipcRenderer.invoke('dialog:ordner', String(titel ?? '')),
	// Updates (Kanal stabil/beta)
	aktualisierung: {
		status: () => ipcRenderer.invoke('aktualisierung:status'),
		setzeKanal: (kanal) => ipcRenderer.invoke('aktualisierung:kanal', String(kanal)),
		setzeAutomatisch: (an) => ipcRenderer.invoke('aktualisierung:automatisch', an === true),
		suchen: () => ipcRenderer.invoke('aktualisierung:suchen'),
		neustart: () => ipcRenderer.invoke('aktualisierung:neustart')
	},
	// App-Sperre nach Leerlauf (nur mit Anwendungspasswort)
	appSperre: {
		lesen: () => ipcRenderer.invoke('appsperre:lesen'),
		setzen: (minuten) => ipcRenderer.invoke('appsperre:setzen', Number(minuten)),
		jetzt: () => ipcRenderer.invoke('appsperre:jetzt')
	}
});
