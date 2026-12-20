const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('snapres', {
  applyResolution: (w, h) => ipcRenderer.invoke('apply-resolution', w, h),
  setValorantOnly: (enabled) => ipcRenderer.invoke('valorant-switch-enabled', enabled),
  selectStretch: (w, h) => ipcRenderer.invoke('valorant-switch-select', w, h),
  applyDesktopResolution: (w, h) => ipcRenderer.invoke('valorant-desktop-resolution', w, h),
  onValorantStatus: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('valorant-switch-status', listener);
    return () => ipcRenderer.removeListener('valorant-switch-status', listener);
  },
  getDisplayContext: () => ipcRenderer.invoke('get-display-context'),
  addResolution: (w, h) => ipcRenderer.invoke('add-resolution', w, h),
  removeResolution: (w, h) => ipcRenderer.invoke('remove-resolution', w, h),
  fixScaling: () => ipcRenderer.invoke('fix-scaling'),
  onAddProgress: (callback) => {
    const listener = (_event, stage) => callback(stage);
    ipcRenderer.on('add-resolution-progress', listener);
    return () => ipcRenderer.removeListener('add-resolution-progress', listener);
  },
  getProfiles: () => ipcRenderer.invoke('get-profiles'),
  saveProfiles: (profiles) => ipcRenderer.invoke('save-profiles', profiles),
  checkDriverStatus: () => ipcRenderer.invoke('check-driver-status'),
  disableDriver: () => ipcRenderer.invoke('disable-driver'),
  enableDriver: () => ipcRenderer.invoke('enable-driver'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
});
