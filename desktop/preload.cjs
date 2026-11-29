const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('usageTray', {
  getReading: () => ipcRenderer.invoke('usage:read'),
  onReading: (callback) => {
    const listener = (_event, reading) => callback(reading)
    ipcRenderer.on('usage:updated', listener)
    return () => ipcRenderer.removeListener('usage:updated', listener)
  },
  setIcon: (images) => ipcRenderer.send('usage:icon', images),
})
