const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getPathForFile: (file) => (webUtils && webUtils.getPathForFile ? webUtils.getPathForFile(file) : (file.path || '')),
  loadPermits: () => ipcRenderer.invoke('load-permits'),
  openPDF: (fileName, year) => ipcRenderer.invoke('open-pdf', fileName, year),
  attachNotam: (permitId, localFilePath) => ipcRenderer.invoke('attach-notam', permitId, localFilePath),
  autoIngestNotam: (localFilePath) => ipcRenderer.invoke('auto-ingest-notam', localFilePath),
  openNotam: (notamFile) => ipcRenderer.invoke('open-notam', notamFile),
  savePermit: (permitData, localFilePath) => ipcRenderer.invoke('save-permit', permitData, localFilePath),
  convertToKml: (filePath) => ipcRenderer.invoke('convert-to-kml', filePath),
  loadAirportKml: () => ipcRenderer.invoke('load-airport-kml'),
  convertUlg: (filePath, outputDir, formats, ceilingFt) => ipcRenderer.invoke('convert-ulg', filePath, outputDir, formats, ceilingFt),
  convertDji: (filePath, apiKey, outputDir, formats, ceilingFt) => ipcRenderer.invoke('convert-dji', filePath, apiKey, outputDir, formats, ceilingFt),
  parseFlightLog: (filePath, apiKey, outputDir, formats, ceilingFt) => ipcRenderer.invoke('parse-flight-log', filePath, apiKey, outputDir, formats, ceilingFt),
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

