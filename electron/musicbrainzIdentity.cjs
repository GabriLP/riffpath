const NON_ALBUM_MARKERS = [
  'live', 'concert', 'remix', 'mix', 'demo', 'acoustic', 'unplugged',
  'karaoke', 'instrumental', 'cover', 'tribute', 'radio edit', 'edit',
  'session', 'bootleg', 'soundtrack version', 'mono single',
]
const ALBUM_VARIANT_MARKERS = ['anniversary', 'deluxe', 'remaster', 'mono']

function normalizeMusicText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function parseMusicBrainzQuery(input) {
  const query = String(input ?? '').trim().replace(/\s+/g, ' ')
  const by = query.match(/^(.+?)\s+by\s+(.+)$/i)
  if (by) return { raw: query, title: by[1].trim(), artist: by[2].trim(), alternateIntent: hasNonAlbumMarker(query) }
  const separator = query.match(/^(.+?)\s+(?:-|–|—|\|)\s+(.+)$/)
  if (separator) return { raw: query, artist: separator[1].trim(), title: separator[2].trim(), alternateIntent: hasNonAlbumMarker(query) }
  return { raw: query, title: query, artist: '', alternateIntent: hasNonAlbumMarker(query) }
}

function rankMusicBrainzCandidates(input, recordings) {
  const parsed = typeof input === 'string' ? parseMusicBrainzQuery(input) : input
  const candidates = Array.isArray(recordings) ? recordings : []
  const ranked = candidates.map((recording) => {
    const title = String(recording.title ?? '').trim() || 'Titolo sconosciuto'
    const artist = (recording['artist-credit'] ?? []).map((credit) => credit?.name).filter(Boolean).join(', ') || 'Artista sconosciuto'
    const disambiguation = String(recording.disambiguation ?? '').trim()
    const releaseList = Array.isArray(recording['release-list']) ? recording['release-list'] : []
    const releaseInfo = releaseList.map((release) => ({
      title: release?.title ?? null,
      type: release?.['release-group']?.['primary-type'] || release?.['primary-type'] || null,
      secondaryTypes: Array.isArray(release?.['release-group']?.['secondary-type-list'])
        ? release['release-group']['secondary-type-list']
        : Array.isArray(release?.['secondary-type-list']) ? release['secondary-type-list'] : [],
    }))
    const albumRelease = releaseInfo.find((release) => release.type === 'Album' && !release.secondaryTypes.includes('Compilation'))
    const release = albumRelease || releaseInfo[0] || null
    const releaseType = release?.type || null
    const albumLikely = releaseList.length ? Boolean(albumRelease) : true
    const alternateVersion = hasNonAlbumMarker(`${title} ${disambiguation}`) || !albumLikely
    const albumVariant = hasAlbumVariantMarker(`${title} ${disambiguation}`)
    const titleScore = textSimilarity(parsed.title, title)
    const artistScore = parsed.artist ? textSimilarity(parsed.artist, artist) : .55
    const metadataScore = Math.max(0, Math.min(1, Number(recording.score ?? 0) / 100))
    const penalty = alternateVersion && !parsed.alternateIntent ? .28 : 0
    const confidence = round3(Math.max(0, Math.min(1, titleScore * .45 + artistScore * .3 + metadataScore * .25 - penalty)))
    return {
      id: recording.id,
      title,
      artist,
      firstReleaseDate: recording['first-release-date'] ?? null,
      score: Number(recording.score ?? 0),
      disambiguation: disambiguation || null,
      alternateVersion,
      albumVariant,
      albumLikely,
      releaseType,
      releaseTitle: release?.title ?? null,
      identityConfidence: confidence,
      matchReason: alternateVersion && !parsed.alternateIntent ? 'Versione alternativa penalizzata: verifica che non sia live/remix/demo.' : confidence >= .82 ? 'Identità molto coerente con la ricerca.' : 'Corrispondenza parziale: controlla artista e versione.',
    }
  })
  const unique = new Map()
  ranked.sort((left, right) => right.identityConfidence - left.identityConfidence || right.score - left.score)
  ranked.forEach((item) => {
    const key = `${normalizeMusicText(item.title)}|${normalizeMusicText(item.artist)}|${item.firstReleaseDate ?? ''}`
    if (!unique.has(key)) unique.set(key, item)
  })
  return [...unique.values()]
}

function hasNonAlbumMarker(value) {
  const normalized = normalizeMusicText(value)
  return NON_ALBUM_MARKERS.some((marker) => normalized.includes(normalizeMusicText(marker)))
}

function hasAlbumVariantMarker(value) {
  const normalized = normalizeMusicText(value)
  return ALBUM_VARIANT_MARKERS.some((marker) => normalized.includes(normalizeMusicText(marker)))
}

function textSimilarity(left, right) {
  const a = normalizeMusicText(left)
  const b = normalizeMusicText(right)
  if (!a || !b) return 0
  if (a === b) return 1
  if (a.includes(b) || b.includes(a)) return .86
  const leftTokens = new Set(a.split(' '))
  const rightTokens = new Set(b.split(' '))
  const intersection = [...leftTokens].filter((token) => rightTokens.has(token)).length
  return intersection / Math.max(1, new Set([...leftTokens, ...rightTokens]).size)
}

function round3(value) { return Math.round(value * 1_000) / 1_000 }

module.exports = { normalizeMusicText, parseMusicBrainzQuery, rankMusicBrainzCandidates, hasNonAlbumMarker, hasAlbumVariantMarker }
