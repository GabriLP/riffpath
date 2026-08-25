const crypto = require('node:crypto')
const path = require('node:path')
const { archiveUrl, classifyArchiveRights } = require('./internetArchive.cjs')

const MAX_TAB_BYTES = 64 * 1024 * 1024
const TAB_EXTENSIONS = new Set(['.gp3', '.gp4', '.gp5', '.gpx', '.gp', '.musicxml', '.xml', '.mid', '.midi'])

function clean(value) { return String(Array.isArray(value) ? value[0] : value || '').replace(/\s+/g, ' ').trim() }
function safeTabFile(file) {
  const name = String(file?.name || '')
  if (!name || name.includes('\0') || path.isAbsolute(name) || name.split(/[\\/]/).some((part) => part === '..')) return null
  const extension = path.extname(name).toLowerCase()
  if (extension === '.xml' && /_(?:meta|files|scandata|djvu)\.xml$/i.test(name)) return null
  const sizeBytes = Number(file.size)
  if (!TAB_EXTENSIONS.has(extension) || file.private === true || file.private === 'true' || !Number.isFinite(sizeBytes) || sizeBytes < 4 || sizeBytes > MAX_TAB_BYTES) return null
  const source = clean(file.source).toLowerCase()
  const formatScore = ['.gp', '.gpx', '.gp5', '.gp4', '.gp3'].includes(extension) ? 60 : ['.musicxml', '.xml'].includes(extension) ? 55 : 40
  return { name, extension, format: clean(file.format) || null, sizeBytes, source: source || null, md5: clean(file.md5).toLowerCase() || null, sha1: clean(file.sha1).toLowerCase() || null, score: formatScore + (source === 'original' ? 20 : 0) }
}

function normalizeArchiveTabCandidate(identifier, payload) {
  const metadata = payload?.metadata || {}
  const rights = classifyArchiveRights(metadata)
  const files = (payload?.files || []).map(safeTabFile).filter(Boolean).sort((left, right) => right.score - left.score || left.sizeBytes - right.sizeBytes)
  const openlyDownloadable = rights.status === 'open-license' || rights.status === 'public-domain'
  return {
    identifier,
    title: clean(metadata.title) || identifier,
    creator: clean(metadata.creator) || clean(metadata.uploader) || 'Uploader non indicato',
    sourceUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
    licenseUrl: rights.licenseUrl,
    rightsText: rights.rightsText,
    rightsStatus: rights.status,
    downloadable: openlyDownloadable && files.length > 0,
    files: openlyDownloadable ? files : [],
  }
}

function buildArchiveTabQuery(query) {
  const terms = clean(query).replace(/["\\]/g, ' ').split(/\s+/).filter(Boolean)
  if (!terms.length) throw new Error('Inserisci artista o titolo da cercare.')
  const identity = terms.map((term) => `(title:${JSON.stringify(term)} OR creator:${JSON.stringify(term)} OR description:${JSON.stringify(term)})`).join(' AND ')
  return `(mediatype:texts OR mediatype:software OR mediatype:data) AND ${identity}`
}

async function searchArchiveTabs(query, { fetchImpl = fetch, rows = 20 } = {}) {
  const params = new URLSearchParams({ q: buildArchiveTabQuery(query), fl: 'identifier,title,creator', rows: String(Math.max(1, Math.min(40, rows))), page: '1', output: 'json' })
  const response = await fetchImpl(`https://archive.org/advancedsearch.php?${params}`, { headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
  if (!response.ok) throw new Error(`Internet Archive non disponibile (${response.status}).`)
  const docs = (await response.json())?.response?.docs || []
  const results = await Promise.all(docs.map(async (doc) => {
    try {
      const metadata = await fetchImpl(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, { headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
      return metadata.ok ? normalizeArchiveTabCandidate(doc.identifier, await metadata.json()) : null
    } catch { return null }
  }))
  return results.filter((candidate) => candidate?.downloadable).slice(0, 10)
}

async function downloadArchiveTab({ identifier, fileName, fetchImpl = fetch, signal } = {}) {
  if (!identifier || !fileName) throw new Error('Tablatura Archive non valida.')
  const metadataResponse = await fetchImpl(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, { signal, headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
  if (!metadataResponse.ok) throw new Error(`Metadati Archive non disponibili (${metadataResponse.status}).`)
  const candidate = normalizeArchiveTabCandidate(identifier, await metadataResponse.json())
  const file = candidate.files.find((item) => item.name === fileName)
  if (!candidate.downloadable || !file) throw new Error('La tablatura non è più disponibile con una licenza aperta verificabile.')
  const response = await fetchImpl(archiveUrl(identifier, file.name), { signal, headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
  if (!response.ok) throw new Error(`Download tablatura non riuscito (${response.status}).`)
  const statedLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(statedLength) && statedLength > MAX_TAB_BYTES) throw new Error('La tablatura supera il limite di 64 MB.')
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length > MAX_TAB_BYTES || !sniffTab(bytes, file.extension)) throw new Error('Il contenuto scaricato non corrisponde al formato dichiarato.')
  if (file.md5 && crypto.createHash('md5').update(bytes).digest('hex') !== file.md5) throw new Error('Checksum MD5 Archive non corrispondente.')
  if (file.sha1 && crypto.createHash('sha1').update(bytes).digest('hex') !== file.sha1) throw new Error('Checksum SHA-1 Archive non corrispondente.')
  return {
    name: path.basename(file.name),
    mimeType: ['.mid', '.midi'].includes(file.extension) ? 'audio/midi' : ['.xml', '.musicxml'].includes(file.extension) ? 'application/vnd.recordare.musicxml+xml' : 'application/octet-stream',
    bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    provenance: { provider: 'Internet Archive', sourceUrl: candidate.sourceUrl, licenseUrl: candidate.licenseUrl, rightsText: candidate.rightsText, creator: candidate.creator },
  }
}

function sniffTab(bytes, extension) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 4) return false
  if (extension === '.mid' || extension === '.midi') return bytes.subarray(0, 4).toString('ascii') === 'MThd'
  if (extension === '.xml' || extension === '.musicxml') return /<score-partwise\b/i.test(bytes.subarray(0, Math.min(bytes.length, 64 * 1024)).toString('utf8'))
  if (extension === '.gpx') return bytes.subarray(0, 4).toString('ascii') === 'BCFS' || bytes.subarray(0, 2).toString('ascii') === 'PK'
  if (extension === '.gp') return bytes.subarray(0, 2).toString('ascii') === 'PK' || bytes.subarray(0, 4).toString('ascii') === 'BCFS' || bytes.subarray(0, 20).toString('ascii').includes('FICHIER GUITAR PRO')
  return bytes.subarray(0, Math.min(bytes.length, 32)).toString('ascii').includes('FICHIER GUITAR PRO')
}

module.exports = { MAX_TAB_BYTES, buildArchiveTabQuery, downloadArchiveTab, normalizeArchiveTabCandidate, safeTabFile, searchArchiveTabs, sniffTab }
