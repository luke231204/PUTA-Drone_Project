const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getPathForFile: (file) => (webUtils && webUtils.getPathForFile ? webUtils.getPathForFile(file) : (file.path || '')),
  loadPermits: () => ipcRenderer.invoke('load-permits'),
  openPDF: (fileName, year) => ipcRenderer.invoke('open-pdf', fileName, year),
  attachNotam: (permitId, localFilePath) => ipcRenderer.invoke('attach-notam', permitId, localFilePath),
  autoIngestNotam: (localFilePath) => ipcRenderer.invoke('auto-ingest-notam', localFilePath),
  openNotam: (notamFile) => ipcRenderer.invoke('open-notam', notamFile),
  savePermit: (permitData, localFilePath) => ipcRenderer.invoke('save-permit', permitData, localFilePath),
  deletePermit: (permitId) => ipcRenderer.invoke('delete-permit', permitId),
  parsePermitPdf: (filePath) => ipcRenderer.invoke('parse-permit-pdf', filePath),
  convertToKml: (filePath) => ipcRenderer.invoke('convert-to-kml', filePath),
  loadAirportKml: () => ipcRenderer.invoke('load-airport-kml'),
  convertUlg: (filePath, outputDir, formats, ceilingFt) => ipcRenderer.invoke('convert-ulg', filePath, outputDir, formats, ceilingFt),
  convertDji: (filePath, apiKey, outputDir, formats, ceilingFt) => ipcRenderer.invoke('convert-dji', filePath, apiKey, outputDir, formats, ceilingFt),
  parseFlightLog: (filePath, apiKey, outputDir, formats, ceilingFt) => ipcRenderer.invoke('parse-flight-log', filePath, apiKey, outputDir, formats, ceilingFt),
  loadSorties: () => ipcRenderer.invoke('sorties-load-all'),
  saveSortie: (permitId, sortie) => ipcRenderer.invoke('sorties-save', permitId, sortie),
  deleteSortie: (sortieId) => ipcRenderer.invoke('sorties-delete', sortieId),
  updateSortieRawUrl: (sortieId, rawFileUrl) => ipcRenderer.invoke('sorties-update-raw-url', sortieId, rawFileUrl),
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),
  exportRegistryReport: (format, rows, summary) => ipcRenderer.invoke('export-registry-report', format, rows, summary),
  exportAnalyticsReport: (format, payload) => ipcRenderer.invoke('export-analytics-report', format, payload),
  setTitlebarTheme: (isDark) => ipcRenderer.invoke('set-titlebar-theme', !!isDark),
  updaterCheck: () => ipcRenderer.invoke('updater-check'),
  updaterDownload: () => ipcRenderer.invoke('updater-download'),
  updaterInstall: () => ipcRenderer.invoke('updater-install'),
  onUpdaterEvent: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('updater-event', handler);
    return () => ipcRenderer.removeListener('updater-event', handler);
  },
  signUp: (email, password, role) => ipcRenderer.invoke('auth-sign-up', email, password, role),
  signIn: (email, password) => ipcRenderer.invoke('auth-sign-in', email, password),
  getSession: () => ipcRenderer.invoke('auth-get-session'),
  logout: () => ipcRenderer.invoke('auth-logout'),
  getPendingInspectors: () => ipcRenderer.invoke('auth-get-pending'),
  approveInspector: (userId) => ipcRenderer.invoke('auth-approve-inspector', userId),
  getAllProfiles: () => ipcRenderer.invoke('auth-get-all-profiles'),
  updateProfile: (userId, updates) => ipcRenderer.invoke('auth-update-profile', userId, updates),
  getDiagnostics: () => ipcRenderer.invoke('sys-get-diagnostics'),
  selectFile: (options) => ipcRenderer.invoke('dialog-select-file', options),
});

