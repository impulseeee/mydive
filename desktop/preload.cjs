const { contextBridge, ipcRenderer } = require('electron')
function listen(channel, fn) {
  const handler = (_event, value) => fn(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}
contextBridge.exposeInMainWorld('aerisDesktop', {
  onHotkey: (fn) => listen('aeris:hotkey', fn),
  onView: (fn) => listen('aeris:view', fn),
  compact: (state) => ipcRenderer.send('aeris:compact', Boolean(state)),
  openExternal: (url) => ipcRenderer.send('aeris:external', String(url)),
})
