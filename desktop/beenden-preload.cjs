/** Brücke für das Fenster „Datensicherung vor dem Beenden“ (beenden.html) */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('beenden', {
	ohne: () => ipcRenderer.send('beenden:ohne-sicherung')
});
