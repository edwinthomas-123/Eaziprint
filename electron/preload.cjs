const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,

  // Desktop OAuth Authentication
  startGoogleLogin: async () => {
    return await ipcRenderer.invoke('start-google-login');
  },

  cancelGoogleLogin: async () => {
    return await ipcRenderer.invoke('cancel-google-login');
  },

  onGoogleLoginSuccess: (callback) => {
    ipcRenderer.on('desktop-google-auth-success', (event, result) => callback(result));
  },

  openExternal: async (url) => {
    return await ipcRenderer.invoke('open-external', url);
  },

  // Windows Printer Hardware Management
  getWindowsPrinters: async () => {
    return await ipcRenderer.invoke('get-windows-printers');
  },

  printDirect: async (options) => {
    return await ipcRenderer.invoke('print-to-windows-printer', options);
  },

  printTestPage: async (printerName) => {
    return await ipcRenderer.invoke('print-test-page', printerName);
  }
});
