/** Brücke für das Entsperrfenster (sperre.html) – nur die Aufrufe, die es braucht. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sperre', {
	entsperren: (passwort) => ipcRenderer.invoke('sperre:entsperren', String(passwort)),
	wiederherstellen: (code) => ipcRenderer.invoke('sperre:wiederherstellen', String(code)),
	festlegen: (passwort) => ipcRenderer.invoke('sperre:festlegen', String(passwort)),
	fertig: () => ipcRenderer.invoke('sperre:fertig')
});
