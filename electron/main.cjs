const { app, BrowserWindow, ipcMain, net, protocol, session, shell, dialog } = require('electron')
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')
const readline = require('node:readline')
const { pathToFileURL } = require('node:url')
const { parseMusicBrainzQuery, rankMusicBrainzCandidates } = require('./musicbrainzIdentity.cjs')
const { extractSongsterrState, rankSongsterrCandidates, buildReferencePortalCandidates } = require('./onlineTabDiscovery.cjs')
const { createRiffPathDatabase } = require('./riffpathDatabase.cjs')
const { identifySongFile, textSimilarity } = require('./songIdentity.cjs')
const { downloadArchiveFile, normalizeArchiveCandidate, searchInternetArchive } = require('./internetArchive.cjs')
const { downloadArchiveTab, searchArchiveTabs } = require('./archiveTabs.cjs')
const { scanVst3 } = require('./vst3Scanner.cjs')
const { applyPendingRestore, exportBackupV2, inspectBackupV2, stageBackupV2 } = require('./backupV2.cjs')
const platformPaths = require('./platformPaths.cjs')

const isDevelopment = !app.isPackaged
const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac'])
let demucsBusy = false
let lastMusicBrainzRequest = 0
let lastSongsterrRequest = 0
const openAudioTokens = new Map()
const OPEN_AUDIO_LICENSES = new Set(['by', 'by-sa', 'by-nc', 'by-nc-sa', 'cc0', 'pdm'])
const SONG_VAULT_VERSION = 1
const MAX_SONG_BYTES = 1024 * 1024 * 1024
let asioProcess = null
let asioLastStatus = null
let riffPathDb = null
const archiveDownloadJobs = new Map()
let vst3ScanJob = null
const backupJobs = new Map()

function songVaultPaths() {
  const root = path.join(app.getPath('userData'), 'song-library')
  return { root, audio: path.join(root, 'audio'), manifest: path.join(root, 'manifest.json') }
}

function fpcalcPath() {
  return platformPaths.fpcalcPath({ root: path.resolve(__dirname, '..'), resourcesPath: process.resourcesPath, isDevelopment })
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256'); const descriptor = fs.openSync(filePath, 'r'); const chunk = Buffer.allocUnsafe(1024 * 1024)
  try { let read = 0; do { read = fs.readSync(descriptor, chunk, 0, chunk.length, null); if (read) hash.update(chunk.subarray(0, read)) } while (read) } finally { fs.closeSync(descriptor) }
  return hash.digest('hex')
}

function cleanupPartialSongDownloads() {
  const audio = songVaultPaths().audio; if (!fs.existsSync(audio)) return
  for (const name of fs.readdirSync(audio)) if (name.endsWith('.part')) { const target = path.resolve(audio, name); if (path.dirname(target) === path.resolve(audio)) fs.rmSync(target, { force: true }) }
}

function readSongVault() {
  const { manifest } = songVaultPaths()
  if (!fs.existsSync(manifest)) return []
  try {
    const value = JSON.parse(fs.readFileSync(manifest, 'utf8'))
    return value?.version === SONG_VAULT_VERSION && Array.isArray(value.files) ? value.files.filter((item) => item && typeof item.id === 'string' && typeof item.storedName === 'string') : []
  } catch { return [] }
}

function writeSongVault(files) {
  const { root, manifest } = songVaultPaths()
  fs.mkdirSync(root, { recursive: true })
  fs.writeFileSync(manifest, JSON.stringify({ version: SONG_VAULT_VERSION, updatedAt: new Date().toISOString(), files }, null, 2), 'utf8')
}

function publicSongRecord(record) {
  const { storedName, ...visible } = record
  return visible
}

function registerSongVaultHandlers() {
  ipcMain.handle('song-vault:list', () => readSongVault().map(publicSongRecord).sort((a, b) => b.savedAt - a.savedAt))
  ipcMain.handle('song-vault:store', (_event, inputs) => {
    if (!Array.isArray(inputs) || !inputs.length || inputs.length > 250) throw new Error('Selezione di file non valida.')
    const locations = songVaultPaths()
    fs.mkdirSync(locations.audio, { recursive: true })
    const records = readSongVault()
    const saved = []
    for (const input of inputs) {
      const originalName = typeof input?.name === 'string' ? path.basename(input.name).slice(0, 180) : ''
      const extension = path.extname(originalName).toLowerCase()
      if (!originalName || !AUDIO_EXTENSIONS.has(extension)) throw new Error(`Formato non supportato: ${originalName || 'file senza nome'}`)
      const id = crypto.randomUUID()
      const storedName = `${id}${extension}`
      const destination = path.join(locations.audio, storedName)
      if (typeof input.path === 'string' && path.isAbsolute(input.path)) {
        const source = path.resolve(input.path)
        const stats = fs.statSync(source)
        if (!stats.isFile() || stats.size < 44 || stats.size > MAX_SONG_BYTES) throw new Error(`Dimensione non valida: ${originalName}`)
        fs.copyFileSync(source, destination)
      } else if (input.bytes instanceof ArrayBuffer) {
        const bytes = Buffer.from(input.bytes)
        if (bytes.length < 44 || bytes.length > MAX_SONG_BYTES) throw new Error(`Dimensione non valida: ${originalName}`)
        fs.writeFileSync(destination, bytes)
      } else throw new Error(`Il file non è accessibile: ${originalName}`)
      const sizeBytes = fs.statSync(destination).size
      const record = {
        id, storedName, originalName, mimeType: typeof input.mimeType === 'string' ? input.mimeType : 'application/octet-stream', sizeBytes,
        catalogId: typeof input.catalogId === 'string' ? input.catalogId : null,
        artist: typeof input.artist === 'string' ? input.artist.slice(0, 160) : null,
        title: typeof input.title === 'string' ? input.title.slice(0, 160) : null,
        savedAt: Date.now(),
      }
      if (riffPathDb) {
        const songId = riffPathDb.ensureSong({ id: record.catalogId || record.id, artist: record.artist, title: record.title, catalogId: record.catalogId, contentStatus: record.catalogId ? 'curated' : 'estimated' })
        riffPathDb.saveAsset({ id: record.id, songId, kind: 'audio', relativePath: path.relative(app.getPath('userData'), destination), originalName, mimeType: record.mimeType, sha256: sha256File(destination), sizeBytes, associationStatus: 'associated' })
      }
      records.push(record); saved.push(publicSongRecord(record))
    }
    writeSongVault(records)
    return saved
  })
  ipcMain.handle('song-vault:load', (_event, id) => {
    const record = readSongVault().find((item) => item.id === id)
    if (!record) throw new Error('Brano non trovato nell’archivio RiffPath.')
    const locations = songVaultPaths()
    const filePath = path.resolve(locations.audio, record.storedName)
    const relative = path.relative(locations.audio, filePath)
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(filePath)) throw new Error('File archiviato non disponibile.')
    const bytes = fs.readFileSync(filePath)
    return { ...publicSongRecord(record), bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
  })
}

function archiveMimeType(fileName) {
  const extension = path.extname(fileName).toLowerCase()
  return extension === '.flac' ? 'audio/flac' : extension === '.wav' ? 'audio/wav' : extension === '.ogg' || extension === '.oga' ? 'audio/ogg' : extension === '.m4a' ? 'audio/mp4' : 'audio/mpeg'
}

function sendArchiveJob(sender, payload) {
  if (!sender.isDestroyed()) sender.send('archive:download-progress', payload)
}

function registerSongIntelligenceHandlers() {
  ipcMain.handle('song:identify', async (_event, input) => {
    let filePath = null; let temporaryPath = null; let originalName = typeof input?.name === 'string' ? path.basename(input.name).slice(0, 180) : ''
    if (typeof input?.assetId === 'string') {
      const record = readSongVault().find((item) => item.id === input.assetId)
      if (!record) throw new Error('Asset RiffPath non trovato.')
      filePath = path.join(songVaultPaths().audio, record.storedName); originalName = record.originalName
    } else if (typeof input?.path === 'string' && path.isAbsolute(input.path)) {
      filePath = path.resolve(input.path)
    } else if (input?.bytes instanceof ArrayBuffer) {
      const bytes = Buffer.from(input.bytes)
      if (bytes.length < 44 || bytes.length > MAX_SONG_BYTES) throw new Error('Audio da identificare non valido.')
      const temporaryRoot = path.join(app.getPath('userData'), 'temp-identification'); fs.mkdirSync(temporaryRoot, { recursive: true })
      temporaryPath = path.join(temporaryRoot, `${crypto.randomUUID()}${path.extname(originalName).toLowerCase()}`); fs.writeFileSync(temporaryPath, bytes); filePath = temporaryPath
    }
    if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) throw new Error('File audio non accessibile.')
    const candidates = Array.isArray(input?.catalogCandidates) ? input.catalogCandidates.slice(0, 100) : []
    try {
      const identity = await identifySongFile({ filePath, originalName, fpcalcPath: fpcalcPath(), acoustidClientId: process.env.RIFFPATH_ACOUSTID_CLIENT_ID || riffPathDb?.getSetting('acoustidClientId', ''), catalogCandidates: candidates })
      if (riffPathDb) {
        const songId = riffPathDb.ensureSong({ id: identity.catalogId || identity.recordingMbid || input?.assetId || undefined, artist: identity.artist, title: identity.title, catalogId: identity.catalogId, contentStatus: identity.catalogId ? 'curated' : 'estimated' })
        riffPathDb.saveIdentity(songId, identity)
      }
      return identity
    } finally { if (temporaryPath) try { fs.rmSync(temporaryPath, { force: true }) } catch { /* Best effort. */ } }
  })

  ipcMain.handle('archive:search', (_event, input) => searchInternetArchive(input, { rows: 12 }))
  ipcMain.handle('archive:tab-search', (_event, query) => searchArchiveTabs(query, { rows: 20 }))
  ipcMain.handle('archive:tab-download', (_event, input) => downloadArchiveTab(input))
  ipcMain.handle('archive:download', (event, input) => {
    if (!input?.identifier || !input?.fileName) throw new Error('Selezione Archive non valida.')
    const jobId = crypto.randomUUID(); const controller = new AbortController(); archiveDownloadJobs.set(jobId, controller)
    const sender = event.sender
    Promise.resolve().then(async () => {
      const metadataResponse = await fetch(`https://archive.org/metadata/${encodeURIComponent(input.identifier)}`, { signal: controller.signal, headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
      if (!metadataResponse.ok) throw new Error(`Metadati Archive non disponibili (${metadataResponse.status}).`)
      const candidate = normalizeArchiveCandidate(input.identifier, await metadataResponse.json())
      const selectedFile = candidate.files.find((file) => file.name === input.fileName)
      if (!candidate.downloadable || !selectedFile) throw new Error('Il file Archive non è più disponibile per il download.')
      const result = await downloadArchiveFile({ candidate, file: selectedFile, destinationDirectory: songVaultPaths().audio, acknowledgeUnknownRights: input.acknowledgeUnknownRights === true, signal: controller.signal, onProgress: (progress) => sendArchiveJob(sender, { jobId, status: 'downloading', ...progress }) })
      const expectedIdentity = input.expectedIdentity && typeof input.expectedIdentity === 'object' ? input.expectedIdentity : {}
      const identity = await identifySongFile({ filePath: result.path, originalName: result.originalName, fpcalcPath: fpcalcPath(), acoustidClientId: process.env.RIFFPATH_ACOUSTID_CLIENT_ID || riffPathDb?.getSetting('acoustidClientId', ''), catalogCandidates: expectedIdentity.title ? [expectedIdentity] : [] })
      const sameRecording = expectedIdentity.recordingMbid && identity.recordingMbid === expectedIdentity.recordingMbid
      const titleMatch = textSimilarity(identity.title, expectedIdentity.title); const artistMatch = textSimilarity(identity.artist, expectedIdentity.artist)
      const associated = Boolean(sameRecording || (titleMatch >= 0.78 && (!expectedIdentity.artist || artistMatch >= 0.65)))
      const record = {
        id: crypto.randomUUID(), storedName: path.basename(result.path), originalName: result.originalName, mimeType: archiveMimeType(result.originalName), sizeBytes: result.sizeBytes,
        catalogId: associated ? expectedIdentity.catalogId || null : null, artist: associated ? expectedIdentity.artist || identity.artist : identity.artist,
        title: associated ? expectedIdentity.title || identity.title : identity.title, savedAt: Date.now(), associationStatus: associated ? 'associated' : 'unassociated',
        provenance: { provider: 'internet-archive', identifier: candidate.identifier, sourceUrl: candidate.sourceUrl, uploader: candidate.uploader || candidate.creator, licenseUrl: candidate.licenseUrl, rightsText: candidate.rightsText, rightsStatus: candidate.rightsStatus, fileName: selectedFile.name },
      }
      const records = readSongVault(); records.push(record); writeSongVault(records)
      if (riffPathDb) {
        const sourceId = riffPathDb.saveSource({ provider: 'internet-archive', externalId: candidate.identifier, sourceUrl: candidate.sourceUrl, uploader: candidate.uploader || candidate.creator, licenseUrl: candidate.licenseUrl, rightsText: candidate.rightsText, rightsStatus: candidate.rightsStatus, metadata: { fileName: selectedFile.name, format: selectedFile.format } })
        const songId = associated ? riffPathDb.ensureSong({ id: expectedIdentity.catalogId || expectedIdentity.recordingMbid || undefined, artist: record.artist, title: record.title, catalogId: expectedIdentity.catalogId, contentStatus: expectedIdentity.catalogId ? 'curated' : 'estimated' }) : null
        riffPathDb.saveAsset({ id: record.id, songId, sourceId, kind: 'audio', relativePath: path.relative(app.getPath('userData'), result.path), originalName: result.originalName, mimeType: record.mimeType, sha256: result.sha256, sizeBytes: result.sizeBytes, associationStatus: record.associationStatus })
        if (songId) riffPathDb.saveIdentity(songId, identity)
      }
      sendArchiveJob(sender, { jobId, status: 'completed', result: { ...publicSongRecord(record), identity, canAnalyze: associated } })
    }).catch((error) => sendArchiveJob(sender, { jobId, status: controller.signal.aborted ? 'cancelled' : 'failed', error: controller.signal.aborted ? 'Download annullato.' : error.message })).finally(() => archiveDownloadJobs.delete(jobId))
    return { jobId }
  })
  ipcMain.handle('archive:cancel-download', (_event, jobId) => {
    const controller = archiveDownloadJobs.get(jobId); if (!controller) return false; controller.abort(); return true
  })
}

function registerVst3Handlers() {
  ipcMain.handle('vst3:scan', async (event) => {
    if (vst3ScanJob) throw new Error('Una scansione VST3 è già in corso.')
    const id = crypto.randomUUID(); const controller = new AbortController(); vst3ScanJob = { id, controller }
    event.sender.send('vst3:scan-progress', { id, status: 'started', scanned: 0, total: 0 })
    try {
      const descriptors = await scanVst3({ signal: controller.signal, onProgress: (progress) => { if (!event.sender.isDestroyed()) event.sender.send('vst3:scan-progress', { id, status: 'scanning', scanned: progress.scanned, total: progress.total, pluginName: path.basename(progress.path || '') }) } })
      const publicDescriptors = descriptors.map(({ path: _path, ...descriptor }) => descriptor)
      riffPathDb?.setSetting('vst3Descriptors', publicDescriptors)
      if (!event.sender.isDestroyed()) event.sender.send('vst3:scan-progress', { id, status: 'completed', scanned: descriptors.length, total: descriptors.length })
      return publicDescriptors
    } finally { vst3ScanJob = null }
  })
  ipcMain.handle('vst3:cancel-scan', (_event, id) => {
    if (!vst3ScanJob || vst3ScanJob.id !== id) return false
    vst3ScanJob.controller.abort(); return true
  })
}

function registerPersistenceHandlers() {
  ipcMain.handle('profile:import-legacy', (_event, snapshot) => {
    if (!riffPathDb || !snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return { imported: 0 }
    const entries = Object.entries(snapshot).filter(([key, value]) => key.startsWith('riffpath-') && key.length <= 120 && typeof value === 'string' && value.length <= 4_000_000).slice(0, 100)
    for (const [key, value] of entries) riffPathDb.setSetting(`legacy:${key}`, value)
    riffPathDb.setSetting('legacyMigrationCompletedAt', new Date().toISOString())
    return { imported: entries.length }
  })
  ipcMain.handle('backup:export-v2', async (event) => {
    const selection = await dialog.showSaveDialog({ title: 'Esporta backup RiffPath v2', defaultPath: `RiffPath-backup-${new Date().toISOString().slice(0, 10)}.riffpath`, filters: [{ name: 'RiffPath backup', extensions: ['riffpath'] }] })
    if (selection.canceled || !selection.filePath) return { cancelled: true }
    riffPathDb?.database.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    const jobId = crypto.randomUUID(); const controller = new AbortController(); backupJobs.set(jobId, controller); const sender = event.sender
    Promise.resolve().then(() => exportBackupV2({ userDataPath: app.getPath('userData'), destination: selection.filePath, signal: controller.signal, onProgress: (progress) => { if (!sender.isDestroyed()) sender.send('backup:v2-progress', { jobId, status: 'writing', ...progress }) } }))
      .then((result) => { if (!sender.isDestroyed()) sender.send('backup:v2-progress', { jobId, status: 'completed', destination: result.destination, manifest: result.manifest }) })
      .catch((error) => { if (!sender.isDestroyed()) sender.send('backup:v2-progress', { jobId, status: controller.signal.aborted ? 'cancelled' : 'failed', error: error.message }) })
      .finally(() => backupJobs.delete(jobId))
    return { cancelled: false, jobId }
  })
  ipcMain.handle('backup:cancel-v2', (_event, jobId) => { const controller = backupJobs.get(jobId); if (!controller) return false; controller.abort(); return true })
  ipcMain.handle('backup:inspect-v2', async () => {
    const selection = await dialog.showOpenDialog({ title: 'Leggi backup RiffPath v2', properties: ['openFile'], filters: [{ name: 'RiffPath backup', extensions: ['riffpath'] }] })
    if (selection.canceled || !selection.filePaths[0]) return { cancelled: true }
    const inspected = await inspectBackupV2(selection.filePaths[0]); return inspected ? { cancelled: false, manifest: inspected.manifest } : { cancelled: false, legacyV1: true }
  })
  ipcMain.handle('backup:restore-v2', async (event) => {
    const selection = await dialog.showOpenDialog({ title: 'Ripristina backup RiffPath v2', properties: ['openFile'], filters: [{ name: 'RiffPath backup', extensions: ['riffpath'] }] })
    if (selection.canceled || !selection.filePaths[0]) return { cancelled: true }
    const result = await stageBackupV2({ filePath: selection.filePaths[0], userDataPath: app.getPath('userData'), onProgress: (progress) => { if (!event.sender.isDestroyed()) event.sender.send('backup:v2-progress', { jobId: 'restore', status: 'writing', ...progress }) } })
    return { cancelled: false, ...result }
  })
}

function asioHostPath() {
  return platformPaths.nativeAudioHostPath({ root: path.resolve(__dirname, '..'), resourcesPath: process.resourcesPath, isDevelopment })
}

function transcriptionCorePath() {
  return platformPaths.transcriptionCorePath({ root: path.resolve(__dirname, '..'), resourcesPath: process.resourcesPath, isDevelopment })
}

function transcriptionModelPath() {
  return platformPaths.transcriptionModelPath({ root: path.resolve(__dirname, '..'), resourcesPath: process.resourcesPath, isDevelopment })
}

function registerTranscriptionHandlers() {
  ipcMain.handle('transcription:infer', (_event, input) => {
    const host = transcriptionCorePath()
    const model = transcriptionModelPath()
    if (!fs.existsSync(host) || !fs.existsSync(model)) throw new Error('Motore ONNX nativo non incluso in questa build.')
    if (!(input instanceof ArrayBuffer) || input.byteLength === 0 || input.byteLength % 4 !== 0 || input.byteLength > 22_050 * 60 * 90 * 4) throw new Error('Audio nativo non valido.')
    return new Promise((resolve, reject) => {
      const child = spawn(host, ['--transcribe', model], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      const stdout = []
      const stderr = []
      let outputBytes = 0
      const timeout = setTimeout(() => { child.kill(); reject(new Error('Trascrizione nativa scaduta.')) }, 20 * 60_000)
      child.stdout.on('data', (chunk) => {
        outputBytes += chunk.length
        if (outputBytes > 32 * 1024 * 1024) { child.kill(); reject(new Error('Risposta nativa troppo grande.')); return }
        stdout.push(chunk)
      })
      child.stderr.on('data', (chunk) => stderr.push(chunk))
      child.on('error', (error) => { clearTimeout(timeout); reject(error) })
      child.on('close', (code) => {
        clearTimeout(timeout)
        if (code !== 0) { reject(new Error(Buffer.concat(stderr).toString('utf8').trim() || `Motore Rust terminato con codice ${code}`)); return }
        try { resolve(JSON.parse(Buffer.concat(stdout).toString('utf8'))) } catch { reject(new Error('Risposta ONNX non valida.')) }
      })
      child.stdin.end(Buffer.from(input))
    })
  })
  ipcMain.handle('transcription:optimize', (_event, input) => {
    const host = transcriptionCorePath()
    if (!fs.existsSync(host)) throw new Error('Motore Rust di trascrizione non incluso in questa build.')
    if (!input || !Array.isArray(input.notes) || input.notes.length > 20_000) throw new Error('Richiesta di ottimizzazione non valida.')
    const result = spawnSync(host, [], {
      windowsHide: true,
      encoding: 'utf8',
      input: JSON.stringify(input),
      timeout: 20_000,
      maxBuffer: 32 * 1024 * 1024,
    })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(result.stderr.trim() || `Motore Rust terminato con codice ${result.status}`)
    try { return JSON.parse(result.stdout) } catch { throw new Error('Risposta non valida dal motore Rust.') }
  })
}

function listAsioDrivers() {
  const host = asioHostPath()
  if (!['win32', 'linux'].includes(process.platform) || !fs.existsSync(host)) return []
  const result = spawnSync(host, ['--list'], { windowsHide: true, encoding: 'utf8', timeout: 8_000 })
  if (result.status !== 0) return []
  try { return JSON.parse(result.stdout.trim()).drivers ?? [] } catch { return [] }
}

function stopAsioHost() {
  if (!asioProcess) return
  try { asioProcess.stdin.write(`${JSON.stringify({ command: 'stop' })}\n`) } catch { /* already closed */ }
  const processToStop = asioProcess
  setTimeout(() => { if (!processToStop.killed) processToStop.kill() }, 1_500).unref()
  asioProcess = null
  asioLastStatus = null
}

function registerAsioHandlers() {
  ipcMain.handle('audio:asio-status', () => ({
    available: ['win32', 'linux'].includes(process.platform) && fs.existsSync(asioHostPath()),
    provider: process.platform === 'linux' ? 'pipewire' : 'asio',
    drivers: listAsioDrivers(), running: Boolean(asioProcess), status: asioLastStatus,
  }))
  ipcMain.handle('audio:asio-start', async (event, input) => {
    const host = asioHostPath()
    if (!fs.existsSync(host)) throw new Error('Motore ASIO non incluso in questa build.')
    const drivers = listAsioDrivers()
    const driver = typeof input?.driver === 'string' && drivers.includes(input.driver) ? input.driver : drivers[0]
    if (!driver) throw new Error('Backend audio nativo non disponibile.')
    const inputChannel = input?.inputChannel === 1 ? 1 : 2
    const preset = ['clean', 'crunch', 'high-gain'].includes(input?.preset) ? input.preset : 'clean'
    const volume = Math.max(0, Math.min(.85, Number(input?.volume ?? .35)))
    const noise = Math.max(0, Math.min(1, Number(input?.noiseReduction ?? .85)))
    stopAsioHost()
    return await new Promise((resolve, reject) => {
      let settled = false
      let errorOutput = ''
      const child = spawn(host, ['--driver', driver, '--input', String(inputChannel), '--preset', preset, '--volume', String(volume), '--noise', String(noise)], { windowsHide: true })
      asioProcess = child
      const lines = readline.createInterface({ input: child.stdout })
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        stopAsioHost()
        reject(new Error('Il driver ASIO non ha risposto entro 8 secondi.'))
      }, 8_000)
      lines.on('line', (line) => {
        let update
        try { update = JSON.parse(line) } catch { return }
        if (update.type === 'ready') asioLastStatus = update
        if (!event.sender.isDestroyed()) event.sender.send('audio:asio-event', update)
        if (!settled && update.type === 'ready') { settled = true; clearTimeout(timer); resolve(update) }
        if (!settled && update.type === 'error') { settled = true; clearTimeout(timer); reject(new Error(update.message)) }
      })
      child.stderr.on('data', (chunk) => { errorOutput += chunk.toString() })
      child.on('error', (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error) } })
      child.on('exit', (code) => {
        if (asioProcess === child) { asioProcess = null; asioLastStatus = null }
        if (!event.sender.isDestroyed()) event.sender.send('audio:asio-event', { type: 'stopped', code })
        if (!settled) { settled = true; clearTimeout(timer); reject(new Error(errorOutput.trim() || `ASIO terminato con codice ${code}`)) }
      })
    })
  })
  ipcMain.handle('audio:asio-loopback', async (_event, input) => {
    if (process.platform !== 'win32') throw new Error('Il loopback hardware automatico richiede il backend ASIO Windows.')
    const host = asioHostPath()
    if (!fs.existsSync(host)) throw new Error('Motore ASIO non incluso in questa build.')
    const drivers = listAsioDrivers()
    const driver = typeof input?.driver === 'string' && drivers.includes(input.driver) ? input.driver : drivers[0]
    if (!drivers.includes(driver)) throw new Error('Driver ASIO non disponibile.')
    const inputChannel = input?.inputChannel === 1 ? 1 : 2
    const pulses = Math.max(4, Math.min(12, Number(input?.pulses ?? 8)))
    stopAsioHost()
    return await new Promise((resolve, reject) => {
      let settled = false
      let errorOutput = ''
      const child = spawn(host, ['--loopback', '--driver', driver, '--input', String(inputChannel), '--pulses', String(pulses)], { windowsHide: true })
      asioProcess = child
      const lines = readline.createInterface({ input: child.stdout })
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        try { child.kill() } catch { /* already stopped */ }
        if (asioProcess === child) asioProcess = null
        reject(new Error('Il loopback ASIO non ha risposto entro 10 secondi.'))
      }, 10_000)
      lines.on('line', (line) => {
        let update
        try { update = JSON.parse(line) } catch { return }
        if (update.type === 'loopback-result') {
          settled = true
          clearTimeout(timer)
          resolve(update)
        }
        if (update.type === 'error' && !settled) {
          settled = true
          clearTimeout(timer)
          reject(new Error(update.message))
        }
      })
      child.stderr.on('data', (chunk) => { errorOutput += chunk.toString() })
      child.on('error', (error) => {
        if (!settled) { settled = true; clearTimeout(timer); reject(error) }
      })
      child.on('exit', (code) => {
        if (asioProcess === child) { asioProcess = null; asioLastStatus = null }
        if (!settled) { settled = true; clearTimeout(timer); reject(new Error(errorOutput.trim() || `Loopback ASIO terminato con codice ${code}`)) }
      })
    })
  })
  ipcMain.handle('audio:asio-command', (_event, command) => {
    if (!asioProcess?.stdin.writable) return false
    const safe = command?.command === 'preset' && ['clean', 'crunch', 'high-gain'].includes(command.value)
      ? { command: 'preset', value: command.value }
      : command?.command === 'volume' ? { command: 'volume', value: Math.max(0, Math.min(.85, Number(command.value))) }
      : command?.command === 'noise' ? { command: 'noise', value: Math.max(0, Math.min(1, Number(command.value))) }
      : command?.command === 'monitor' ? { command: 'monitor', enabled: Boolean(command.enabled) }
      : command?.command === 'control-panel' ? { command: 'control-panel' }
      : command?.command === 'tone-rig' && command.rig?.schema === 'riffpath-tone-rig/v1' && Array.isArray(command.rig.modules) && command.rig.modules.length <= 24 && JSON.stringify(command.rig).length <= 64_000
        ? { command: 'tone-rig', rig: command.rig, mode: command.mode === 'perform' ? 'perform' : 'auto' }
      : null
    if (!safe) return false
    asioProcess.stdin.write(`${JSON.stringify(safe)}\n`)
    return true
  })
  ipcMain.handle('audio:asio-stop', () => { stopAsioHost(); return true })
}

function runtimePythonPath() {
  return platformPaths.demucsPythonPath({ userDataPath: app.getPath('userData'), root: path.resolve(__dirname, '..'), isDevelopment })
}

function runProcess(command, args, onOutput) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' } })
    let output = ''
    const collect = (chunk) => {
      const text = chunk.toString()
      output += text
      onOutput?.(text)
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.on('error', reject)
    child.on('close', (code) => code === 0 ? resolve(output) : reject(new Error(output.trim() || `Processo terminato con codice ${code}`)))
  })
}

function findSystemPython() {
  const candidates = process.platform === 'win32'
    ? [['py', ['-3.12']], ['python', []]]
    : [['python3', []], ['python', []]]
  return candidates.find(([command, prefix]) => {
    const check = spawnSync(command, [...prefix, '--version'], { windowsHide: true })
    return check.status === 0
  }) ?? null
}

function hasNvidiaGpu() {
  const commands = process.platform === 'win32'
    ? ['C:\\Windows\\System32\\nvidia-smi.exe', 'C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe', 'nvidia-smi']
    : ['nvidia-smi']
  return commands.some((command) => {
    if (path.isAbsolute(command) && !fs.existsSync(command)) return false
    return spawnSync(command, ['--query-gpu=name', '--format=csv,noheader'], { windowsHide: true }).status === 0
  })
}

function inspectDemucsRuntime(pythonPath) {
  if (!fs.existsSync(pythonPath)) return null
  const script = [
    'import demucs, torch',
    'device = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"',
    'print(f"{demucs.__version__}|{torch.__version__}|{device}")',
  ].join('; ')
  const check = spawnSync(pythonPath, ['-c', script], { windowsHide: true, encoding: 'utf8' })
  if (check.status !== 0) return null
  const [demucsVersion, torchVersion, device] = check.stdout.trim().split('|')
  return { demucsVersion, torchVersion, device, cuda: device !== 'CPU' }
}

function sendDemucsProgress(sender, stage, progress, message) {
  if (!sender.isDestroyed()) sender.send('demucs:progress', { stage, progress, message })
}

function registerDemucsHandlers() {
  ipcMain.handle('demucs:status', async () => {
    const pythonPath = runtimePythonPath()
    if (!fs.existsSync(pythonPath)) return { ready: false, message: 'Motore locale non installato' }
    const runtime = inspectDemucsRuntime(pythonPath)
    return runtime
      ? { ready: true, message: `Demucs ${runtime.demucsVersion} · ${runtime.device} · torch ${runtime.torchVersion}` }
      : { ready: false, message: 'Runtime presente ma incompleto: reinstallazione necessaria' }
  })

  ipcMain.handle('demucs:setup', async (event) => {
    if (demucsBusy) throw new Error('Un altro processo Demucs è già in corso.')
    demucsBusy = true
    try {
      const systemPython = findSystemPython()
      if (!systemPython) throw new Error('Python 3.12 non trovato. Installa Python e riprova.')
      const runtimeRoot = path.join(app.getPath('userData'), 'demucs-runtime')
      const runtimePython = platformPaths.demucsPythonPath({ userDataPath: app.getPath('userData'), root: path.resolve(__dirname, '..'), isDevelopment: false })
      sendDemucsProgress(event.sender, 'installing', 0.05, 'Creo il runtime isolato…')
      if (!fs.existsSync(runtimePython)) {
        await runProcess(systemPython[0], [...systemPython[1], '-m', 'venv', runtimeRoot])
      }
      sendDemucsProgress(event.sender, 'installing', 0.15, 'Aggiorno il gestore dei pacchetti…')
      await runProcess(runtimePython, ['-m', 'pip', 'install', '--disable-pip-version-check', '--upgrade', 'pip'], (text) => {
        if (text.includes('%')) sendDemucsProgress(event.sender, 'installing', 0.2, 'Preparo il runtime…')
      })
      const gpuAvailable = hasNvidiaGpu()
      const torchIndex = gpuAvailable ? 'https://download.pytorch.org/whl/cu130' : 'https://download.pytorch.org/whl/cpu'
      sendDemucsProgress(event.sender, 'installing', 0.25, gpuAvailable ? 'Scarico PyTorch CUDA 13…' : 'Scarico PyTorch CPU…')
      await runProcess(runtimePython, ['-m', 'pip', 'install', '--disable-pip-version-check', '--index-url', torchIndex, 'torch==2.13.0'], (text) => {
        if (text.includes('Downloading')) sendDemucsProgress(event.sender, 'installing', 0.5, 'Download del motore neurale…')
      })
      sendDemucsProgress(event.sender, 'installing', 0.72, 'Installo Demucs e il codec audio…')
      await runProcess(runtimePython, ['-m', 'pip', 'install', '--disable-pip-version-check', 'demucs==4.1.0', 'numpy>=2.0'])
      const runtime = inspectDemucsRuntime(runtimePython)
      if (!runtime) throw new Error('Il runtime è stato installato ma non supera il controllo finale.')
      sendDemucsProgress(event.sender, 'installing', 1, 'Motore locale pronto')
      return { ready: true, message: `Demucs ${runtime.demucsVersion} · ${runtime.device}` }
    } finally {
      demucsBusy = false
    }
  })

  ipcMain.handle('demucs:separate', (event, inputPath) => separateGuitar(event, inputPath))
  ipcMain.handle('demucs:separate-buffer', (event, input) => separateGuitar(event, input))
}

function registerCatalogHandlers() {
  ipcMain.handle('catalog:musicxml-discover', async (_event, input) => {
    const query = sanitizeSearch(input?.query)
    const requestedRoot = typeof input?.root === 'string' && path.isAbsolute(input.root) ? path.resolve(input.root) : null
    const defaultRoot = path.join(app.getPath('userData'), 'musicxml')
    let root = requestedRoot && fs.existsSync(requestedRoot) && fs.statSync(requestedRoot).isDirectory() ? requestedRoot : null
    if (!root && fs.existsSync(defaultRoot) && fs.statSync(defaultRoot).isDirectory()) root = defaultRoot
    if (!root) {
      const selection = await dialog.showOpenDialog({
        title: 'Scegli la cartella delle tablature MusicXML',
        properties: ['openDirectory', 'createDirectory'],
      })
      if (selection.canceled || !selection.filePaths[0]) return { cancelled: true, root: null, files: [] }
      root = path.resolve(selection.filePaths[0])
    }
    const files = discoverMusicXmlFiles(root, query)
    return { cancelled: false, root, files }
  })

  ipcMain.handle('catalog:online-tab-search', async (_event, input) => {
    const query = sanitizeSearch(input)
    const portals = buildReferencePortalCandidates(query)
    const waitMs = Math.max(0, 650 - (Date.now() - lastSongsterrRequest))
    if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs))
    lastSongsterrRequest = Date.now()
    const url = new URL('https://www.songsterr.com/')
    url.searchParams.set('pattern', query)
    const response = await net.fetch(url.toString(), { headers: { 'User-Agent': 'RiffPath/0.46.1 (local-first guitar learning app)' } })
    if (!response.ok) return portals
    const html = await response.text()
    try { return [...rankSongsterrCandidates(query, extractSongsterrState(html)), ...portals] } catch { return portals }
  })

  ipcMain.handle('catalog:musicbrainz-search', async (_event, input) => {
    const query = sanitizeSearch(input)
    const parsed = parseMusicBrainzQuery(query)
    const waitMs = Math.max(0, 1_100 - (Date.now() - lastMusicBrainzRequest))
    if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs))
    lastMusicBrainzRequest = Date.now()
    const url = new URL('https://musicbrainz.org/ws/2/recording')
    // When the user gives “artist - title” (or “title by artist”), use the
    // structured Lucene fields. A free-text query otherwise lets MusicBrainz
    // return unrelated compilations and similarly named recordings.
    const albumGuard = 'primarytype:album -secondarytype:compilation'
    const structuredQuery = parsed.artist
      ? `artist:"${escapeLucene(parsed.artist)}" AND recording:"${escapeLucene(parsed.title)}" AND ${albumGuard}`
      : `${query} AND ${albumGuard}`
    url.searchParams.set('query', structuredQuery)
    url.searchParams.set('limit', '25')
    url.searchParams.set('fmt', 'json')
    const response = await net.fetch(url.toString(), { headers: { 'User-Agent': 'RiffPath/0.46.1 (local-first guitar learning app)' } })
    if (!response.ok) throw new Error(`MusicBrainz non disponibile (${response.status}).`)
    const data = await response.json()
    // RiffPath is interested in the album master by default. Keep the
    // alternate versions out of the candidate list instead of silently
    // presenting a live/remix recording as if it were the original.
    return rankMusicBrainzCandidates(query, data.recordings)
      .filter((candidate) => !candidate.alternateVersion && candidate.albumLikely)
      .slice(0, 15)
  })

  ipcMain.handle('catalog:open-audio-search', async (_event, input) => {
    const query = sanitizeSearch(input)
    const url = new URL('https://api.openverse.org/v1/audio/')
    url.searchParams.set('q', query)
    url.searchParams.set('page_size', '18')
    url.searchParams.set('license', [...OPEN_AUDIO_LICENSES].join(','))
    url.searchParams.set('category', 'music')
    const response = await net.fetch(url.toString(), { headers: { 'User-Agent': 'RiffPath/0.46.1 (local-first guitar learning app)' } })
    if (!response.ok) throw new Error(`Openverse non disponibile (${response.status}).`)
    const data = await response.json()
    return (data.results ?? []).flatMap((item) => {
      if (!item.id || !item.url || !OPEN_AUDIO_LICENSES.has(item.license)) return []
      const sourceUrl = safeHttpsUrl(item.foreign_landing_url)
      const audioUrl = safeHttpsUrl(item.url)
      if (!sourceUrl || !audioUrl) return []
      const token = crypto.randomUUID()
      const result = {
        id: token,
        title: item.title || 'Brano senza titolo',
        creator: item.creator || 'Autore sconosciuto',
        license: String(item.license).toUpperCase(),
        licenseVersion: item.license_version ?? null,
        sourceUrl,
        durationMs: item.duration ?? null,
        provider: item.provider ?? item.source ?? 'Openverse',
      }
      openAudioTokens.set(token, { ...result, audioUrl })
      return [result]
    })
  })

  ipcMain.handle('catalog:download-open-audio', async (_event, token) => {
    const item = openAudioTokens.get(token)
    if (!item) throw new Error('Risultato scaduto: esegui nuovamente la ricerca.')
    const response = await net.fetch(item.audioUrl, { headers: { 'User-Agent': 'RiffPath/0.46.1' } })
    if (!response.ok) throw new Error(`Download non riuscito (${response.status}).`)
    const declaredSize = Number(response.headers.get('content-length') ?? 0)
    if (declaredSize > 200 * 1024 * 1024) throw new Error('Il file supera il limite di 200 MB.')
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength > 200 * 1024 * 1024) throw new Error('Il file supera il limite di 200 MB.')
    const mimeType = response.headers.get('content-type')?.split(';')[0] || 'audio/mpeg'
    const extension = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('wav') ? 'wav' : 'mp3'
    const safeTitle = item.title.replace(/[<>:"/\\|?*\x00-\x1F]/g, '').slice(0, 90) || 'open-audio'
    return { name: `${safeTitle}.${extension}`, mimeType, bytes, attribution: { creator: item.creator, license: item.license, sourceUrl: item.sourceUrl } }
  })

  ipcMain.handle('catalog:open-source', async (_event, input) => {
    const url = safeHttpsUrl(input)
    if (!url) throw new Error('Indirizzo fonte non valido.')
    await shell.openExternal(url)
  })
}

function discoverMusicXmlFiles(root, query) {
  const candidates = []
  const queue = [root]
  const visited = new Set()
  while (queue.length && candidates.length < 250) {
    const current = queue.shift()
    let real
    try { real = fs.realpathSync(current) } catch { continue }
    if (visited.has(real)) continue
    visited.add(real)
    let entries
    try { entries = fs.readdirSync(real, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      const filePath = path.join(real, entry.name)
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !['node_modules', 'dist', 'build'].includes(entry.name.toLowerCase())) queue.push(filePath)
        continue
      }
      const extension = path.extname(entry.name).toLowerCase()
      if (extension !== '.musicxml' && extension !== '.xml') continue
      let stats
      try { stats = fs.statSync(filePath) } catch { continue }
      if (!stats.isFile() || stats.size > 20 * 1024 * 1024) continue
      const score = musicXmlFilenameScore(entry.name, query)
      candidates.push({ filePath, name: entry.name, score, modifiedAt: stats.mtimeMs })
    }
  }
  candidates.sort((left, right) => right.score - left.score || right.modifiedAt - left.modifiedAt || left.name.localeCompare(right.name))
  return candidates.slice(0, 32).flatMap(({ filePath, name }) => {
    try { return [{ name, xml: fs.readFileSync(filePath, 'utf8') }] } catch { return [] }
  })
}

function musicXmlFilenameScore(fileName, query) {
  const normalize = (value) => String(value).toLocaleLowerCase('it-IT').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const file = normalize(fileName)
  const terms = normalize(query).split(/\s+/).filter((term) => term.length >= 2 && !['musicxml', 'guitar', 'guitarpro', 'tab', 'tabs', 'part', 'version'].includes(term))
  if (!terms.length) return 0
  const overlap = terms.reduce((score, term) => score + (file.includes(term) ? 10 : 0), 0)
  return overlap + (file.includes(normalize(query)) ? 15 : 0)
}

function sanitizeSearch(input) {
  if (typeof input !== 'string') throw new Error('Ricerca non valida.')
  const query = input.trim().replace(/[\u0000-\u001F]/g, '').slice(0, 100)
  if (query.length < 2) throw new Error('Inserisci almeno due caratteri.')
  return query
}

function escapeLucene(value) {
  return String(value).replace(/[+\-!(){}[\]^"~*?:\\/]/g, '\\$&')
}

function safeHttpsUrl(input) {
  try {
    const url = new URL(input)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

async function separateGuitar(event, input) {
    if (demucsBusy) throw new Error('Un altro processo Demucs è già in corso.')
    const pythonPath = runtimePythonPath()
    if (!fs.existsSync(pythonPath)) throw new Error('Installa prima il motore locale Demucs.')
    const runtime = inspectDemucsRuntime(pythonPath)
    if (!runtime) throw new Error('Il runtime Demucs è incompleto: reinstallalo.')

    demucsBusy = true
    const jobsRoot = path.join(app.getPath('temp'), 'riffpath-demucs-jobs')
    const jobRoot = path.join(jobsRoot, crypto.randomUUID())
    const outputRoot = path.join(jobRoot, 'stems')
    fs.mkdirSync(outputRoot, { recursive: true })
    try {
      let resolvedInput
      if (typeof input === 'string') {
        if (!path.isAbsolute(input)) throw new Error('Percorso audio non valido.')
        resolvedInput = path.resolve(input)
        if (!fs.existsSync(resolvedInput) || !AUDIO_EXTENSIONS.has(path.extname(resolvedInput).toLowerCase())) {
          throw new Error('Il file audio non è accessibile o il formato non è supportato.')
        }
      } else {
        const safeName = typeof input?.name === 'string' ? path.basename(input.name) : ''
        const extension = path.extname(safeName).toLowerCase()
        const bytes = input?.bytes instanceof ArrayBuffer ? Buffer.from(input.bytes) : null
        if (!bytes || bytes.length < 44 || bytes.length > 512 * 1024 * 1024 || !AUDIO_EXTENSIONS.has(extension)) {
          throw new Error('Audio in memoria non valido o troppo grande.')
        }
        resolvedInput = path.join(jobRoot, `input${extension}`)
        fs.writeFileSync(resolvedInput, bytes)
      }
      sendDemucsProgress(event.sender, 'separating', 0.03, `Carico htdemucs_6s su ${runtime.device}…`)
      await runProcess(pythonPath, [
        '-m', 'demucs.separate', '-n', 'htdemucs_6s', '--two-stems', 'guitar',
        '-d', runtime.cuda ? 'cuda' : 'cpu', '-j', '1', '--out', outputRoot, resolvedInput,
      ], (text) => {
        const match = text.match(/(\d{1,3})%/)
        if (match) {
          const value = Math.min(0.96, 0.08 + Number(match[1]) / 115)
          sendDemucsProgress(event.sender, 'separating', value, `Separazione chitarra · ${match[1]}%`)
        } else if (text.includes('Downloading')) {
          sendDemucsProgress(event.sender, 'separating', 0.05, 'Primo avvio: scarico il modello (~170 MB)…')
        }
      })
      const guitarPath = findFileNamed(outputRoot, 'guitar.wav')
      if (!guitarPath) throw new Error('Demucs ha terminato senza produrre guitar.wav.')
      const stem = fs.readFileSync(guitarPath)
      const noGuitarPath = findFileNamed(outputRoot, 'no_guitar.wav')
      const backing = noGuitarPath ? fs.readFileSync(noGuitarPath) : null
      sendDemucsProgress(event.sender, 'separating', 1, 'Traccia di chitarra pronta')
      return {
        name: `${path.parse(resolvedInput).name} · guitar.wav`,
        mimeType: 'audio/wav',
        bytes: stem.buffer.slice(stem.byteOffset, stem.byteOffset + stem.byteLength),
        backing: backing ? {
          name: `${path.parse(resolvedInput).name} · no guitar.wav`,
          mimeType: 'audio/wav',
          bytes: backing.buffer.slice(backing.byteOffset, backing.byteOffset + backing.byteLength),
        } : null,
      }
    } finally {
      demucsBusy = false
      const relativeJob = path.relative(jobsRoot, jobRoot)
      if (relativeJob && !relativeJob.startsWith('..') && !path.isAbsolute(relativeJob)) {
        fs.rmSync(jobRoot, { recursive: true, force: true })
      }
    }
}

function findFileNamed(root, name) {
  if (!fs.existsSync(root)) return null
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const candidate = path.join(root, entry.name)
    if (entry.isDirectory()) {
      const nested = findFileNamed(candidate, name)
      if (nested) return nested
    } else if (entry.name.toLowerCase() === name) {
      return candidate
    }
  }
  return null
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'riffpath',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
])

function registerAppProtocol() {
  const bundleRoot = path.resolve(__dirname, '..', 'dist')
  protocol.handle('riffpath', (request) => {
    const { host, pathname } = new URL(request.url)
    if (host !== 'app') return new Response('Not found', { status: 404 })

    const requestedPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname)
    const filePath = path.resolve(bundleRoot, `.${requestedPath}`)
    const relativePath = path.relative(bundleRoot, filePath)
    const isSafe = relativePath && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)
    if (!isSafe) return new Response('Bad request', { status: 400 })

    return net.fetch(pathToFileURL(filePath).toString())
  })
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: '#11120f',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#11120f',
      symbolColor: '#f0f1e9',
      height: 42,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  if (isDevelopment) {
    window.loadURL('http://127.0.0.1:5173')
  } else {
    window.loadURL('riffpath://app/index.html')
  }
}

app.whenReady().then(() => {
  registerAppProtocol()
  try {
    applyPendingRestore(app.getPath('userData'))
    cleanupPartialSongDownloads()
    riffPathDb = createRiffPathDatabase(path.join(app.getPath('userData'), 'riffpath.db'))
    const vault = songVaultPaths()
    riffPathDb.importLegacyVault(readSongVault(), vault.audio, app.getPath('userData'))
  } catch (error) {
    console.error('RiffPath SQLite initialization failed; legacy storage remains active.', error)
    riffPathDb = null
  }
  registerDemucsHandlers()
  registerCatalogHandlers()
  registerSongVaultHandlers()
  registerSongIntelligenceHandlers()
  registerVst3Handlers()
  registerPersistenceHandlers()
  registerAsioHandlers()
  registerTranscriptionHandlers()
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'media')
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  stopAsioHost()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  if (vst3ScanJob) vst3ScanJob.controller.abort()
  for (const controller of archiveDownloadJobs.values()) controller.abort()
  for (const controller of backupJobs.values()) controller.abort()
  if (!riffPathDb) return
  try { riffPathDb.close() } catch { /* Already closed. */ }
  riffPathDb = null
})
