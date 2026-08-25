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
  findMusicXml: (input) => ipcRenderer.invoke('catalog:musicxml-discover', input),
  searchOnlineTabs: (query) => ipcRenderer.invoke('catalog:online-tab-search', query),
  searchArchiveTabs: (query) => ipcRenderer.invoke('archive:tab-search', query),
  downloadArchiveTab: (input) => ipcRenderer.invoke('archive:tab-download', input),
  transcribeNative: (samples) => ipcRenderer.invoke('transcription:infer', samples.buffer.slice(samples.byteOffset, samples.byteOffset + samples.byteLength)),
  optimizeTab: (input) => ipcRenderer.invoke('transcription:optimize', input),
  searchOpenAudio: (query) => ipcRenderer.invoke('catalog:open-audio-search', query),
  downloadOpenAudio: (id) => ipcRenderer.invoke('catalog:download-open-audio', id),
  identifySong: async (file, catalogCandidates = []) => {
    const filePath = webUtils.getPathForFile(file)
    return ipcRenderer.invoke('song:identify', { name: file.name, path: filePath || null, bytes: filePath ? null : await file.arrayBuffer(), catalogCandidates })
  },
  identifyStoredSong: (assetId, catalogCandidates = []) => ipcRenderer.invoke('song:identify', { assetId, catalogCandidates }),
  searchArchive: (identityOrQuery) => ipcRenderer.invoke('archive:search', identityOrQuery),
  downloadArchiveAudio: (input) => ipcRenderer.invoke('archive:download', input),
  cancelArchiveDownload: (jobId) => ipcRenderer.invoke('archive:cancel-download', jobId),
  onArchiveDownloadProgress: (callback) => {
    const listener = (_event, update) => callback(update)
    ipcRenderer.on('archive:download-progress', listener)
    return () => ipcRenderer.removeListener('archive:download-progress', listener)
  },
  scanVst3: () => ipcRenderer.invoke('vst3:scan'),
  cancelVst3Scan: (id) => ipcRenderer.invoke('vst3:cancel-scan', id),
  onVst3ScanProgress: (callback) => {
    const listener = (_event, update) => callback(update)
    ipcRenderer.on('vst3:scan-progress', listener)
    return () => ipcRenderer.removeListener('vst3:scan-progress', listener)
  },
  importLegacyProfile: (snapshot) => ipcRenderer.invoke('profile:import-legacy', snapshot),
  exportBackupV2: () => ipcRenderer.invoke('backup:export-v2'),
  cancelBackupV2: (jobId) => ipcRenderer.invoke('backup:cancel-v2', jobId),
  inspectBackupV2: () => ipcRenderer.invoke('backup:inspect-v2'),
  restoreBackupV2: () => ipcRenderer.invoke('backup:restore-v2'),
  onBackupV2Progress: (callback) => {
    const listener = (_event, update) => callback(update)
    ipcRenderer.on('backup:v2-progress', listener)
    return () => ipcRenderer.removeListener('backup:v2-progress', listener)
  },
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
  runAsioLoopback: (options) => ipcRenderer.invoke('audio:asio-loopback', options),
  sendAsioCommand: (command) => ipcRenderer.invoke('audio:asio-command', command),
  stopAsio: () => ipcRenderer.invoke('audio:asio-stop'),
  onAsioEvent: (callback) => {
    const listener = (_event, update) => callback(update)
    ipcRenderer.on('audio:asio-event', listener)
    return () => ipcRenderer.removeListener('audio:asio-event', listener)
  },
})
