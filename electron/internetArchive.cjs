const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const MAX_ARCHIVE_BYTES = 1024 * 1024 * 1024
const AUDIO_EXTENSIONS = new Set(['.flac', '.wav', '.mp3', '.ogg', '.oga', '.m4a'])

function scalar(value) { return Array.isArray(value) ? value[0] : value }
function clean(value) { return String(scalar(value) || '').replace(/\s+/g, ' ').trim() }
function archiveUrl(identifier, fileName = '') {
  const filePath = String(fileName).split('/').map(encodeURIComponent).join('/')
  return `https://archive.org/download/${encodeURIComponent(identifier)}${filePath ? `/${filePath}` : ''}`
}
function classifyArchiveRights(metadata = {}) {
  const licenseUrl = clean(metadata.licenseurl || metadata.licenseUrl)
  const rights = clean(metadata.rights)
  const text = `${licenseUrl} ${rights}`.toLowerCase()
  if (/creativecommons\.org\/(publicdomain|licenses\/cc0)|\bcc0\b|public domain|\bpdm\b/.test(text)) return { status: 'public-domain', licenseUrl: licenseUrl || null, rightsText: rights || null }
  if (/creativecommons\.org\/licenses\/(by|by-sa|by-nc|by-nc-sa|by-nd|by-nc-nd)\//.test(text)) return { status: 'open-license', licenseUrl, rightsText: rights || null }
  if (/all rights reserved|copyrighted|access restricted|not for download|no derivative|permission required/.test(text)) return { status: 'restricted', licenseUrl: licenseUrl || null, rightsText: rights || null }
  return { status: 'unknown', licenseUrl: licenseUrl || null, rightsText: rights || null }
}
function safeArchiveFile(file) {
  const name = String(file?.name || '')
  if (!name || name.includes('\0') || path.isAbsolute(name) || name.split(/[\\/]/).some((part) => part === '..')) return null
  const extension = path.extname(name).toLowerCase()
  if (!AUDIO_EXTENSIONS.has(extension) || file.private === true || file.private === 'true') return null
  const sizeBytes = Number(file.size)
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 44 || sizeBytes > MAX_ARCHIVE_BYTES) return null
  const format = clean(file.format)
  const source = clean(file.source).toLowerCase()
  const formatScore = extension === '.flac' ? 60 : extension === '.wav' ? 55 : extension === '.mp3' ? 42 : extension === '.ogg' || extension === '.oga' ? 36 : 32
  const originalScore = source === 'original' ? 25 : source === 'derivative' ? 0 : 8
  return { name, format: format || null, sizeBytes, source: source || null, md5: clean(file.md5).toLowerCase() || null, sha1: clean(file.sha1).toLowerCase() || null, score: formatScore + originalScore }
}
function rankArchiveFiles(files = []) {
  return files.map(safeArchiveFile).filter(Boolean).sort((a, b) => b.score - a.score || a.sizeBytes - b.sizeBytes)
}
function normalizeArchiveCandidate(identifier, payload) {
  const metadata = payload?.metadata || {}; const rights = classifyArchiveRights(metadata); const files = rankArchiveFiles(payload?.files || [])
  const blocked = rights.status === 'restricted'
  return {
    identifier,
    title: clean(metadata.title) || identifier,
    creator: clean(metadata.creator) || 'Uploader non indicato',
    uploader: clean(metadata.uploader) || null,
    description: clean(metadata.description).slice(0, 500) || null,
    sourceUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
    licenseUrl: rights.licenseUrl,
    rightsText: rights.rightsText,
    rightsStatus: rights.status,
    downloadable: !blocked && files.length > 0,
    requiresAcknowledgement: rights.status === 'unknown',
    files: blocked ? [] : files,
  }
}
function buildArchiveQuery(identityOrQuery) {
  const query = typeof identityOrQuery === 'string' ? clean(identityOrQuery) : clean(`${identityOrQuery?.artist || ''} ${identityOrQuery?.title || ''}`)
  const escaped = query.replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!escaped) throw new Error('Inserisci artista o titolo da cercare.')
  return `mediatype:audio AND (${escaped.split(' ').map((term) => `(title:${JSON.stringify(term)} OR creator:${JSON.stringify(term)})`).join(' AND ')})`
}
async function searchInternetArchive(identityOrQuery, { fetchImpl = fetch, rows = 12 } = {}) {
  const params = new URLSearchParams({ q: buildArchiveQuery(identityOrQuery), fl: 'identifier,title,creator', rows: String(Math.max(1, Math.min(30, rows))), page: '1', output: 'json' })
  const response = await fetchImpl(`https://archive.org/advancedsearch.php?${params}`, { headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
  if (!response.ok) throw new Error(`Internet Archive non disponibile (${response.status}).`)
  const docs = (await response.json())?.response?.docs || []
  const results = await Promise.all(docs.map(async (doc) => {
    try {
      const metadataResponse = await fetchImpl(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, { headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
      if (!metadataResponse.ok) return null
      return normalizeArchiveCandidate(doc.identifier, await metadataResponse.json())
    } catch { return null }
  }))
  return results.filter((candidate) => candidate && candidate.downloadable)
}
function sniffAudio(bytes, extension) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return false
  if (extension === '.flac') return bytes.subarray(0, 4).toString('ascii') === 'fLaC'
  if (extension === '.wav') return bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WAVE'
  if (extension === '.ogg' || extension === '.oga') return bytes.subarray(0, 4).toString('ascii') === 'OggS'
  if (extension === '.m4a') return bytes.subarray(4, 8).toString('ascii') === 'ftyp'
  if (extension === '.mp3') return bytes.subarray(0, 3).toString('ascii') === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  return false
}
function safeStoredName(identifier, fileName) {
  const stem = `${identifier}-${path.basename(fileName, path.extname(fileName))}`.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(0, 140) || crypto.randomUUID()
  return `${stem}${path.extname(fileName).toLowerCase()}`
}
async function downloadArchiveFile({ candidate, file, destinationDirectory, acknowledgeUnknownRights = false, fetchImpl = fetch, signal, onProgress = () => {} }) {
  if (!candidate?.identifier || !file?.name) throw new Error('File Archive non valido.')
  if (candidate.rightsStatus === 'restricted') throw new Error('Il file è indicato come ristretto e non può essere scaricato.')
  if (candidate.rightsStatus === 'unknown' && !acknowledgeUnknownRights) throw new Error('Conferma i diritti non dichiarati per questo singolo file.')
  const verifiedFile = safeArchiveFile(file)
  if (!verifiedFile) throw new Error('Il file Archive non è un audio pubblico valido o supera 1 GB.')
  fs.mkdirSync(destinationDirectory, { recursive: true })
  const destination = path.join(destinationDirectory, safeStoredName(candidate.identifier, verifiedFile.name))
  const partPath = `${destination}.${crypto.randomUUID()}.part`
  const response = await fetchImpl(archiveUrl(candidate.identifier, verifiedFile.name), { signal, headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
  if (!response.ok || !response.body) throw new Error(`Download Archive non riuscito (${response.status}).`)
  const statedLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(statedLength) && statedLength > MAX_ARCHIVE_BYTES) throw new Error('Il file supera il limite di 1 GB.')
  const extension = path.extname(verifiedFile.name).toLowerCase(); const sha256 = crypto.createHash('sha256'); const sha1 = crypto.createHash('sha1'); const md5 = crypto.createHash('md5')
  const stream = fs.createWriteStream(partPath, { flags: 'wx' }); let downloaded = 0; let header = Buffer.alloc(0)
  try {
    const reader = response.body.getReader()
    while (true) {
      const { done, value } = await reader.read(); if (done) break
      const chunk = Buffer.from(value); downloaded += chunk.length
      if (downloaded > MAX_ARCHIVE_BYTES) throw new Error('Il file supera il limite di 1 GB.')
      if (header.length < 64) header = Buffer.concat([header, chunk]).subarray(0, 64)
      sha256.update(chunk); sha1.update(chunk); md5.update(chunk)
      if (!stream.write(chunk)) await new Promise((resolve, reject) => { stream.once('drain', resolve); stream.once('error', reject) })
      onProgress({ downloadedBytes: downloaded, totalBytes: Number.isFinite(statedLength) ? statedLength : verifiedFile.sizeBytes, progress: Math.min(0.99, downloaded / (statedLength || verifiedFile.sizeBytes)) })
    }
    await new Promise((resolve, reject) => stream.end((error) => error ? reject(error) : resolve()))
    if (downloaded < 44 || !sniffAudio(header, extension)) throw new Error('Il contenuto ricevuto non corrisponde al formato audio dichiarato.')
    const digests = { sha256: sha256.digest('hex'), sha1: sha1.digest('hex'), md5: md5.digest('hex') }
    if (verifiedFile.sha1 && digests.sha1 !== verifiedFile.sha1) throw new Error('Checksum SHA-1 Archive non corrispondente.')
    if (verifiedFile.md5 && digests.md5 !== verifiedFile.md5) throw new Error('Checksum MD5 Archive non corrispondente.')
    let finalDestination = destination
    if (fs.existsSync(finalDestination)) finalDestination = path.join(destinationDirectory, `${path.basename(destination, extension)}-${crypto.randomUUID().slice(0, 8)}${extension}`)
    fs.renameSync(partPath, finalDestination)
    onProgress({ downloadedBytes: downloaded, totalBytes: downloaded, progress: 1 })
    return { path: finalDestination, originalName: path.basename(verifiedFile.name), mimeType: response.headers.get('content-type')?.split(';')[0] || 'application/octet-stream', sizeBytes: downloaded, ...digests }
  } catch (error) {
    stream.destroy(); try { fs.rmSync(partPath, { force: true }) } catch { /* Best-effort partial cleanup. */ }
    throw error
  }
}

module.exports = { MAX_ARCHIVE_BYTES, archiveUrl, buildArchiveQuery, classifyArchiveRights, downloadArchiveFile, normalizeArchiveCandidate, rankArchiveFiles, safeArchiveFile, searchInternetArchive, sniffAudio }
