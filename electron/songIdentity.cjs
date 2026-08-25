const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')

const VERSION_MARKERS = [
  ['live', /\b(live|concert|unplugged)\b/i],
  ['remix', /\b(remix|mix|edit|remaster(?:ed)?)\b/i],
  ['cover', /\b(cover|tribute|karaoke)\b/i],
]

function cleanText(value) { return String(value || '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() }
function normalizedText(value) { return cleanText(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() }
function versionKind(...values) {
  const text = values.filter(Boolean).join(' ')
  for (const [kind, pattern] of VERSION_MARKERS) if (pattern.test(text)) return kind
  return text ? 'studio' : 'unknown'
}
function filenameIdentity(filename) {
  const stem = cleanText(path.basename(filename || '', path.extname(filename || '')).replace(/^\d+[\s._-]+/, ''))
  const parts = stem.split(/\s+-\s+|\s+–\s+|\s+—\s+/).map(cleanText).filter(Boolean)
  if (parts.length >= 2) return { artist: parts[0], title: parts.slice(1).join(' - '), versionKind: versionKind(stem) }
  return { artist: null, title: stem || null, versionKind: versionKind(stem) }
}
function textSimilarity(left, right) {
  const a = new Set(normalizedText(left).split(' ').filter(Boolean)); const b = new Set(normalizedText(right).split(' ').filter(Boolean))
  if (!a.size || !b.size) return 0
  let overlap = 0; for (const token of a) if (b.has(token)) overlap += 1
  return overlap / Math.max(a.size, b.size)
}
function rankCatalogCandidates(seed, candidates = []) {
  return candidates.map((candidate) => {
    const artist = textSimilarity(seed.artist, candidate.artist); const title = textSimilarity(seed.title, candidate.title)
    const duration = seed.durationMs && candidate.durationMs ? Math.max(0, 1 - Math.abs(seed.durationMs - candidate.durationMs) / Math.max(15_000, seed.durationMs * 0.08)) : 0
    return { ...candidate, score: artist * 0.38 + title * 0.52 + duration * 0.1 }
  }).filter((candidate) => candidate.score >= 0.35).sort((a, b) => b.score - a.score)
}
function runJsonProcess(executable, args, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); const stdout = []; const stderr = []; let settled = false
    const finish = (callback, value) => { if (settled) return; settled = true; clearTimeout(timeout); callback(value) }
    const timeout = setTimeout(() => { child.kill(); finish(reject, new Error('Fingerprint scaduto.')) }, timeoutMs)
    child.stdout.on('data', (chunk) => stdout.push(chunk)); child.stderr.on('data', (chunk) => stderr.push(chunk)); child.on('error', (error) => finish(reject, error))
    child.on('close', (code) => {
      if (code !== 0) { finish(reject, new Error(Buffer.concat(stderr).toString('utf8').trim() || `fpcalc terminato con codice ${code}`)); return }
      try { finish(resolve, JSON.parse(Buffer.concat(stdout).toString('utf8'))) } catch { finish(reject, new Error('Risposta fpcalc non valida.')) }
    })
  })
}
async function fingerprintFile(filePath, fpcalcPath) {
  if (!fpcalcPath || !fs.existsSync(fpcalcPath)) return null
  const result = await runJsonProcess(fpcalcPath, ['-json', '-length', '120', filePath])
  if (!result?.fingerprint || !Number.isFinite(Number(result.duration))) return null
  return { fingerprint: result.fingerprint, durationMs: Math.round(Number(result.duration) * 1000) }
}
async function lookupAcoustId(fingerprint, clientId, fetchImpl = fetch) {
  if (!fingerprint?.fingerprint || !clientId) return []
  const params = new URLSearchParams({ client: clientId, duration: String(Math.round(fingerprint.durationMs / 1000)), fingerprint: fingerprint.fingerprint, meta: 'recordings+releasegroups+compress', format: 'json' })
  const response = await fetchImpl(`https://api.acoustid.org/v2/lookup?${params}`, { headers: { 'User-Agent': 'RiffPath/0.49 (local desktop guitar learning)' } })
  if (!response.ok) throw new Error(`AcoustID non disponibile (${response.status}).`)
  const payload = await response.json(); if (payload?.status !== 'ok' || !Array.isArray(payload.results)) return []
  const candidates = []
  for (const result of payload.results) for (const recording of result.recordings || []) {
    const releaseGroup = (recording.releasegroups || [])[0]
    candidates.push({ acoustid: result.id || null, recordingMbid: recording.id || null, releaseGroupMbid: releaseGroup?.id || null,
      artist: (recording.artists || []).map((artist) => artist.name).filter(Boolean).join(', ') || null, title: recording.title || null,
      durationMs: Number.isFinite(Number(recording.duration)) ? Math.round(Number(recording.duration) * 1000) : fingerprint.durationMs,
      versionKind: versionKind(recording.title, releaseGroup?.title, releaseGroup?.secondarytypes?.join(' ')), score: Math.max(0, Math.min(1, Number(result.score || 0))) })
  }
  return candidates.sort((a, b) => b.score - a.score)
}
function chooseIdentity({ tags = {}, filename = {}, fingerprint = null, acoustIdCandidates = [], catalogCandidates = [] }) {
  const tagArtist = cleanText(tags.artist); const tagTitle = cleanText(tags.title)
  const seed = { artist: tagArtist || filename.artist, title: tagTitle || filename.title, durationMs: fingerprint?.durationMs || tags.durationMs || null }
  const rankedCatalog = rankCatalogCandidates(seed, catalogCandidates); const acoustid = acoustIdCandidates[0]; const catalog = rankedCatalog[0]; const evidence = []
  if (tagArtist || tagTitle) evidence.push({ source: 'embedded-tags', confidence: tagArtist && tagTitle ? 0.78 : 0.55, artist: tagArtist || null, title: tagTitle || null })
  if (fingerprint) evidence.push({ source: 'chromaprint', confidence: acoustid ? acoustid.score : 0.55, durationMs: fingerprint.durationMs })
  if (acoustid) evidence.push({ source: 'acoustid-musicbrainz', confidence: acoustid.score, recordingMbid: acoustid.recordingMbid, acoustid: acoustid.acoustid })
  if (catalog) evidence.push({ source: 'riffpath-catalog', confidence: catalog.score, catalogId: catalog.id || null })
  if (filename.title) evidence.push({ source: 'filename', confidence: 0.35, artist: filename.artist, title: filename.title })
  const selected = acoustid?.score >= 0.72 ? acoustid : catalog?.score >= 0.76 ? catalog : { artist: tagArtist || filename.artist, title: tagTitle || filename.title, durationMs: fingerprint?.durationMs || tags.durationMs || null, versionKind: versionKind(tags.version, tagTitle, filename.title) }
  let confidence = acoustid?.score >= 0.72 ? 0.72 + acoustid.score * 0.25 : catalog?.score >= 0.76 ? 0.58 + catalog.score * 0.3 : tagArtist && tagTitle ? 0.72 : filename.title ? 0.42 : 0.1
  if (acoustid && tagArtist && tagTitle) confidence += (textSimilarity(acoustid.artist, tagArtist) + textSimilarity(acoustid.title, tagTitle)) * 0.025
  confidence = Math.max(0, Math.min(0.99, confidence))
  const closeResult = acoustIdCandidates[1] && acoustid && acoustid.score - acoustIdCandidates[1].score < 0.06
  const hintedVersion = versionKind(tagTitle, filename.title); const conflictingVersion = acoustid && hintedVersion !== 'unknown' && acoustid.versionKind !== 'unknown' && hintedVersion !== acoustid.versionKind
  return { artist: cleanText(selected.artist) || null, title: cleanText(selected.title) || null, versionKind: selected.versionKind || versionKind(selected.title), durationMs: selected.durationMs || fingerprint?.durationMs || null,
    recordingMbid: selected.recordingMbid || null, releaseGroupMbid: selected.releaseGroupMbid || null, acoustid: selected.acoustid || null, catalogId: selected.id || null,
    confidence, status: confidence >= 0.82 && !closeResult && !conflictingVersion ? 'confirmed' : 'needs-confirmation', evidence,
    alternatives: [...acoustIdCandidates.slice(1, 4), ...rankedCatalog.filter((item) => item.id !== selected.id).slice(0, 3)].map((candidate) => ({ artist: candidate.artist || null, title: candidate.title || null, versionKind: candidate.versionKind || 'unknown', confidence: candidate.score || 0, recordingMbid: candidate.recordingMbid || null, catalogId: candidate.id || null })) }
}
async function identifySongFile({ filePath, originalName, fpcalcPath, acoustidClientId, catalogCandidates = [], fetchImpl = fetch }) {
  let tags = {}
  try {
    const { parseFile } = await import('music-metadata'); const metadata = await parseFile(filePath, { duration: true, skipCovers: true })
    tags = { artist: metadata.common.artist || metadata.common.albumartist || null, title: metadata.common.title || null, version: metadata.common.subtitle || null, durationMs: Number.isFinite(metadata.format.duration) ? Math.round(metadata.format.duration * 1000) : null }
  } catch { /* Unsupported tags must not prevent local identification. */ }
  let fingerprint = null; try { fingerprint = await fingerprintFile(filePath, fpcalcPath) } catch { /* Offline fallback. */ }
  let acoustIdCandidates = []; try { acoustIdCandidates = await lookupAcoustId(fingerprint, acoustidClientId, fetchImpl) } catch { /* Optional service. */ }
  return chooseIdentity({ tags, filename: filenameIdentity(originalName || filePath), fingerprint, acoustIdCandidates, catalogCandidates })
}

module.exports = { chooseIdentity, filenameIdentity, fingerprintFile, identifySongFile, lookupAcoustId, normalizedText, rankCatalogCandidates, textSimilarity, versionKind }
