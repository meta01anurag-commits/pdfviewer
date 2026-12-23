const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getInitialPdfFiles: () => ipcRenderer.invoke('evince:get-initial-pdfs'),
  readPdfByPath: (filePath) => ipcRenderer.invoke('evince:read-pdf-by-path', filePath),
  onOpenPdfFile: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('evince:open-pdf', handler);
    return () => ipcRenderer.removeListener('evince:open-pdf', handler);
  },
});
