const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { pipeline } = require('node:stream/promises')

const MAGIC = Buffer.from('RFPBKV2\0')
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024

function inside(root, candidate) { const relative = path.relative(root, candidate); return relative && !relative.startsWith('..') && !path.isAbsolute(relative) }
function backupSources(userDataPath) {
  const candidates = [path.join(userDataPath, 'riffpath.db'), path.join(userDataPath, 'song-library', 'manifest.json')]
  const audioRoot = path.join(userDataPath, 'song-library', 'audio')
  if (fs.existsSync(audioRoot)) for (const entry of fs.readdirSync(audioRoot, { withFileTypes: true })) if (entry.isFile() && !entry.name.endsWith('.part')) candidates.push(path.join(audioRoot, entry.name))
  return candidates.filter((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile() && inside(userDataPath, candidate))
}
function hashFile(filePath) {
  return new Promise((resolve, reject) => { const hash = crypto.createHash('sha256'); const stream = fs.createReadStream(filePath); stream.on('data', (chunk) => hash.update(chunk)); stream.on('error', reject); stream.on('end', () => resolve(hash.digest('hex'))) })
}
async function buildBackupManifest(userDataPath) {
  const entries = []; let offset = 0
  for (const filePath of backupSources(userDataPath)) { const stats = fs.statSync(filePath); const relativePath = path.relative(userDataPath, filePath).replace(/\\/g, '/'); entries.push({ relativePath, sizeBytes: stats.size, sha256: await hashFile(filePath), offset }); offset += stats.size }
  return { format: 'riffpath-backup', version: 2, createdAt: new Date().toISOString(), entries, totalAssetBytes: offset }
}
async function exportBackupV2({ userDataPath, destination, signal, onProgress = () => {} }) {
  const resolvedDestination = path.resolve(destination); const partPath = `${resolvedDestination}.${crypto.randomUUID()}.part`; fs.mkdirSync(path.dirname(resolvedDestination), { recursive: true })
  const manifest = await buildBackupManifest(userDataPath); const manifestBytes = Buffer.from(JSON.stringify(manifest), 'utf8')
  if (manifestBytes.length > MAX_MANIFEST_BYTES) throw new Error('Manifest backup v2 troppo grande.')
  const header = Buffer.alloc(MAGIC.length + 4); MAGIC.copy(header); header.writeUInt32LE(manifestBytes.length, MAGIC.length)
  const output = fs.createWriteStream(partPath, { flags: 'wx' }); output.write(header); output.write(manifestBytes); let copied = 0
  try {
    for (const entry of manifest.entries) {
      if (signal?.aborted) throw new Error('Backup annullato.')
      const source = path.resolve(userDataPath, ...entry.relativePath.split('/')); if (!inside(userDataPath, source)) throw new Error('Percorso asset non valido nel backup.')
      await pipeline(fs.createReadStream(source), async function* (chunks) { for await (const chunk of chunks) { copied += chunk.length; onProgress({ copiedBytes: copied, totalBytes: manifest.totalAssetBytes, progress: copied / Math.max(1, manifest.totalAssetBytes), file: entry.relativePath }); yield chunk } }, output, { end: false, signal })
    }
    await new Promise((resolve, reject) => output.end((error) => error ? reject(error) : resolve()))
    fs.renameSync(partPath, resolvedDestination)
    return { destination: resolvedDestination, manifest }
  } catch (error) { output.destroy(); try { fs.rmSync(partPath, { force: true }) } catch { /* Best effort. */ } throw error }
}
async function inspectBackupV2(filePath) {
  const handle = await fs.promises.open(filePath, 'r')
  try {
    const header = Buffer.alloc(MAGIC.length + 4); await handle.read(header, 0, header.length, 0)
    if (!header.subarray(0, MAGIC.length).equals(MAGIC)) return null
    const manifestLength = header.readUInt32LE(MAGIC.length); if (!manifestLength || manifestLength > MAX_MANIFEST_BYTES) throw new Error('Manifest backup v2 non valido.')
    const bytes = Buffer.alloc(manifestLength); await handle.read(bytes, 0, manifestLength, header.length); const manifest = JSON.parse(bytes.toString('utf8'))
    if (manifest?.format !== 'riffpath-backup' || manifest.version !== 2 || !Array.isArray(manifest.entries)) throw new Error('Struttura backup v2 non valida.')
    const stats = await handle.stat(); let expectedOffset = 0
    for (const entry of manifest.entries) { if (typeof entry.relativePath !== 'string' || entry.relativePath.split('/').some((part) => part === '..') || !Number.isSafeInteger(entry.sizeBytes) || entry.sizeBytes < 0 || entry.offset !== expectedOffset || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw new Error('Indice asset backup v2 danneggiato.'); expectedOffset += entry.sizeBytes }
    if (header.length + manifestLength + expectedOffset !== stats.size) throw new Error('Contenuto backup v2 incompleto.')
    return { manifest, dataOffset: header.length + manifestLength }
  } finally { await handle.close() }
}

function allowedRestorePath(relativePath) {
  return relativePath === 'riffpath.db' || relativePath === 'song-library/manifest.json' || /^song-library\/audio\/[a-zA-Z0-9._-]+$/.test(relativePath)
}
async function stageBackupV2({ filePath, userDataPath, onProgress = () => {} }) {
  const inspected = await inspectBackupV2(filePath); if (!inspected) throw new Error('Il file non è un backup RiffPath v2.')
  const entries = inspected.manifest.entries.filter((entry) => allowedRestorePath(entry.relativePath))
  if (entries.length !== inspected.manifest.entries.length) throw new Error('Il backup contiene percorsi non autorizzati.')
  const stagingName = `restore-staging-${crypto.randomUUID()}`; const stagingRoot = path.join(userDataPath, stagingName); fs.mkdirSync(stagingRoot, { recursive: true })
  try {
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]; const destination = path.resolve(stagingRoot, ...entry.relativePath.split('/'))
      if (!inside(stagingRoot, destination)) throw new Error('Percorso di ripristino non valido.')
      fs.mkdirSync(path.dirname(destination), { recursive: true }); const hash = crypto.createHash('sha256')
      const start = inspected.dataOffset + entry.offset; const end = start + entry.sizeBytes - 1
      await pipeline(fs.createReadStream(filePath, { start, end }), async function* (chunks) { for await (const chunk of chunks) { hash.update(chunk); yield chunk } }, fs.createWriteStream(destination, { flags: 'wx' }))
      if (hash.digest('hex') !== entry.sha256) throw new Error(`Checksum non valido durante il ripristino: ${entry.relativePath}`)
      onProgress({ restoredFiles: index + 1, totalFiles: entries.length, file: entry.relativePath })
    }
    const pending = { version: 2, stagingName, entries, stagedAt: new Date().toISOString() }
    fs.writeFileSync(path.join(userDataPath, 'pending-restore-v2.json'), JSON.stringify(pending), 'utf8')
    return { manifest: inspected.manifest, restartRequired: true }
  } catch (error) { if (inside(userDataPath, stagingRoot)) fs.rmSync(stagingRoot, { recursive: true, force: true }); throw error }
}
function applyPendingRestore(userDataPath) {
  const pendingPath = path.join(userDataPath, 'pending-restore-v2.json'); if (!fs.existsSync(pendingPath)) return null
  const pending = JSON.parse(fs.readFileSync(pendingPath, 'utf8')); if (pending?.version !== 2 || !/^restore-staging-[a-f0-9-]+$/i.test(pending.stagingName) || !Array.isArray(pending.entries)) throw new Error('Ripristino v2 in attesa non valido.')
  const stagingRoot = path.resolve(userDataPath, pending.stagingName); if (!inside(userDataPath, stagingRoot) || !fs.existsSync(stagingRoot)) throw new Error('Area di ripristino v2 non disponibile.')
  const backupName = `pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}`; const backupRoot = path.join(userDataPath, backupName); fs.mkdirSync(backupRoot, { recursive: true })
  for (const entry of pending.entries) {
    if (!allowedRestorePath(entry.relativePath)) throw new Error('Percorso non autorizzato nel ripristino v2.')
    const staged = path.resolve(stagingRoot, ...entry.relativePath.split('/')); const destination = path.resolve(userDataPath, ...entry.relativePath.split('/'))
    if (!inside(stagingRoot, staged) || !inside(userDataPath, destination) || !fs.existsSync(staged) || fs.statSync(staged).size !== entry.sizeBytes) throw new Error(`Asset di ripristino non valido: ${entry.relativePath}`)
    const digest = crypto.createHash('sha256').update(fs.readFileSync(staged)).digest('hex'); if (digest !== entry.sha256) throw new Error(`Checksum ripristino non valido: ${entry.relativePath}`)
    if (fs.existsSync(destination)) { const recovery = path.resolve(backupRoot, ...entry.relativePath.split('/')); fs.mkdirSync(path.dirname(recovery), { recursive: true }); fs.copyFileSync(destination, recovery) }
    fs.mkdirSync(path.dirname(destination), { recursive: true }); const temporary = `${destination}.restore`; fs.copyFileSync(staged, temporary); fs.rmSync(destination, { force: true }); fs.renameSync(temporary, destination)
  }
  if (pending.entries.some((entry) => entry.relativePath === 'riffpath.db')) for (const suffix of ['-wal', '-shm']) { const sidecar = path.join(userDataPath, `riffpath.db${suffix}`); if (fs.existsSync(sidecar)) { fs.copyFileSync(sidecar, path.join(backupRoot, `riffpath.db${suffix}`)); fs.rmSync(sidecar, { force: true }) } }
  fs.rmSync(pendingPath, { force: true }); fs.rmSync(stagingRoot, { recursive: true, force: true })
  return { restored: pending.entries.length, recoveryDirectory: backupName }
}

module.exports = { MAGIC, applyPendingRestore, buildBackupManifest, exportBackupV2, inspectBackupV2, stageBackupV2 }
