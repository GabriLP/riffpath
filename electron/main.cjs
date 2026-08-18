const { app, BrowserWindow, ipcMain, net, protocol, session, shell } = require('electron')
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')
const readline = require('node:readline')
const { pathToFileURL } = require('node:url')

const isDevelopment = !app.isPackaged
const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac'])
let demucsBusy = false
let lastMusicBrainzRequest = 0
const openAudioTokens = new Map()
const OPEN_AUDIO_LICENSES = new Set(['by', 'by-sa', 'by-nc', 'by-nc-sa', 'cc0', 'pdm'])
const SONG_VAULT_VERSION = 1
const MAX_SONG_BYTES = 1024 * 1024 * 1024
let asioProcess = null
let asioLastStatus = null

function songVaultPaths() {
  const root = path.join(app.getPath('userData'), 'song-library')
  return { root, audio: path.join(root, 'audio'), manifest: path.join(root, 'manifest.json') }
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

function asioHostPath() {
  return isDevelopment
    ? path.resolve(__dirname, '..', 'tools', 'asio-host', 'bin', 'win-x64', 'RiffPath.AsioHost.exe')
    : path.join(process.resourcesPath, 'asio', 'RiffPath.AsioHost.exe')
}

function listAsioDrivers() {
  const host = asioHostPath()
  if (process.platform !== 'win32' || !fs.existsSync(host)) return []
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
    available: process.platform === 'win32' && fs.existsSync(asioHostPath()),
    drivers: listAsioDrivers(), running: Boolean(asioProcess), status: asioLastStatus,
  }))
  ipcMain.handle('audio:asio-start', async (event, input) => {
    const host = asioHostPath()
    if (!fs.existsSync(host)) throw new Error('Motore ASIO non incluso in questa build.')
    const drivers = listAsioDrivers()
    const driver = typeof input?.driver === 'string' && drivers.includes(input.driver) ? input.driver : 'Focusrite USB ASIO'
    if (!drivers.includes(driver)) throw new Error('Driver ASIO non disponibile.')
    const inputChannel = input?.inputChannel === 1 ? 1 : 2
    const preset = ['clean', 'crunch', 'high-gain'].includes(input?.preset) ? input.preset : 'clean'
    const volume = Math.max(0, Math.min(.85, Number(input?.volume ?? .35)))
    stopAsioHost()
    return await new Promise((resolve, reject) => {
      let settled = false
      let errorOutput = ''
      const child = spawn(host, ['--driver', driver, '--input', String(inputChannel), '--preset', preset, '--volume', String(volume)], { windowsHide: true })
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
  ipcMain.handle('audio:asio-command', (_event, command) => {
    if (!asioProcess?.stdin.writable) return false
    const safe = command?.command === 'preset' && ['clean', 'crunch', 'high-gain'].includes(command.value)
      ? { command: 'preset', value: command.value }
      : command?.command === 'volume' ? { command: 'volume', value: Math.max(0, Math.min(.85, Number(command.value))) }
      : command?.command === 'monitor' ? { command: 'monitor', enabled: Boolean(command.enabled) }
      : command?.command === 'control-panel' ? { command: 'control-panel' }
      : null
    if (!safe) return false
    asioProcess.stdin.write(`${JSON.stringify(safe)}\n`)
    return true
  })
  ipcMain.handle('audio:asio-stop', () => { stopAsioHost(); return true })
}

function runtimePythonPath() {
  if (process.env.RIFFPATH_DEMUCS_PYTHON) return process.env.RIFFPATH_DEMUCS_PYTHON
  if (isDevelopment) {
    const developmentRuntime = path.resolve(__dirname, '..', 'work', 'demucs-runtime', 'Scripts', 'python.exe')
    if (fs.existsSync(developmentRuntime)) return developmentRuntime
  }
  return path.join(app.getPath('userData'), 'demucs-runtime', 'Scripts', 'python.exe')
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
      const runtimePython = path.join(runtimeRoot, 'Scripts', 'python.exe')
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
  ipcMain.handle('catalog:musicbrainz-search', async (_event, input) => {
    const query = sanitizeSearch(input)
    const waitMs = Math.max(0, 1_100 - (Date.now() - lastMusicBrainzRequest))
    if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs))
    lastMusicBrainzRequest = Date.now()
    const url = new URL('https://musicbrainz.org/ws/2/recording')
    url.searchParams.set('query', query)
    url.searchParams.set('limit', '15')
    url.searchParams.set('fmt', 'json')
    const response = await net.fetch(url.toString(), { headers: { 'User-Agent': 'RiffPath/0.35.0 (local-first guitar learning app)' } })
    if (!response.ok) throw new Error(`MusicBrainz non disponibile (${response.status}).`)
    const data = await response.json()
    return (data.recordings ?? []).map((recording) => ({
      id: recording.id,
      title: recording.title,
      artist: (recording['artist-credit'] ?? []).map((credit) => credit.name).filter(Boolean).join(', ') || 'Artista sconosciuto',
      firstReleaseDate: recording['first-release-date'] ?? null,
      score: Number(recording.score ?? 0),
    }))
  })

  ipcMain.handle('catalog:open-audio-search', async (_event, input) => {
    const query = sanitizeSearch(input)
    const url = new URL('https://api.openverse.org/v1/audio/')
    url.searchParams.set('q', query)
    url.searchParams.set('page_size', '18')
    url.searchParams.set('license', [...OPEN_AUDIO_LICENSES].join(','))
    url.searchParams.set('category', 'music')
    const response = await net.fetch(url.toString(), { headers: { 'User-Agent': 'RiffPath/0.35.0 (local-first guitar learning app)' } })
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
    const response = await net.fetch(item.audioUrl, { headers: { 'User-Agent': 'RiffPath/0.35.0' } })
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

function sanitizeSearch(input) {
  if (typeof input !== 'string') throw new Error('Ricerca non valida.')
  const query = input.trim().replace(/[\u0000-\u001F]/g, '').slice(0, 100)
  if (query.length < 2) throw new Error('Inserisci almeno due caratteri.')
  return query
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
  registerDemucsHandlers()
  registerCatalogHandlers()
  registerSongVaultHandlers()
  registerAsioHandlers()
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
