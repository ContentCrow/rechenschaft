/** Brücke für das Fenster „Datensicherung vor dem Beenden“ (beenden.html) */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('beenden', {
	/** 'ohne' | 'erneut' | 'zurueck' */
	waehle: (wahl) => ipcRenderer.send('beenden:wahl', String(wahl)),
	/** Stand der Sicherung: { art: 'laeuft' } oder { art: 'fehler', fehler: [{ name, meldung }], zeitlimit } */
	beiStand: (fn) => ipcRenderer.on('beenden:stand', (_e, stand) => fn(stand))
});
