const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('riffPath', {
  platform: process.platform,
  desktop: true,
  getDemucsStatus: () => ipcRenderer.invoke('demucs:status'),
  setupDemucs: () => ipcRenderer.invoke('demucs:setup'),
  separateGuitar: async (file) => {
    const filePath = webUtils.getPathForFile(file)
    if (filePath) return ipcRenderer.invoke('demucs:separate', filePath)
    const bytes = await file.arrayBuffer()
    return ipcRenderer.invoke('demucs:separate-buffer', { name: file.name, bytes })
  },
  onDemucsProgress: (callback) => {
    const listener = (_event, update) => callback(update)
    ipcRenderer.on('demucs:progress', listener)
    return () => ipcRenderer.removeListener('demucs:progress', listener)
  },
  searchMusicBrainz: (query) => ipcRenderer.invoke('catalog:musicbrainz-search', query),
  searchOpenAudio: (query) => ipcRenderer.invoke('catalog:open-audio-search', query),
  downloadOpenAudio: (id) => ipcRenderer.invoke('catalog:download-open-audio', id),
  openSourceUrl: (url) => ipcRenderer.invoke('catalog:open-source', url),
  storeSongFiles: async (files, associations) => {
    const inputs = []
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index]
      const filePath = webUtils.getPathForFile(file)
      inputs.push({
        name: file.name, mimeType: file.type, path: filePath || null,
        bytes: filePath ? null : await file.arrayBuffer(), ...(associations[index] || {}),
      })
    }
    return ipcRenderer.invoke('song-vault:store', inputs)
  },
  listStoredSongs: () => ipcRenderer.invoke('song-vault:list'),
  loadStoredSong: (id) => ipcRenderer.invoke('song-vault:load', id),
  getAsioStatus: () => ipcRenderer.invoke('audio:asio-status'),
  startAsio: (options) => ipcRenderer.invoke('audio:asio-start', options),
  sendAsioCommand: (command) => ipcRenderer.invoke('audio:asio-command', command),
  stopAsio: () => ipcRenderer.invoke('audio:asio-stop'),
  onAsioEvent: (callback) => {
    const listener = (_event, update) => callback(update)
    ipcRenderer.on('audio:asio-event', listener)
    return () => ipcRenderer.removeListener('audio:asio-event', listener)
  },
})
