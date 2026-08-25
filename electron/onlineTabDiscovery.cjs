const { parseMusicBrainzQuery } = require('./musicbrainzIdentity.cjs')

const ALTERNATE_MARKERS = /\b(live|concert|remix|demo|cover|tribute|karaoke|acoustic|unplugged|lesson|tutorial|simplified|easy|beginner|begginer|bass|ukulele|solo|symphony|symphonic|orchestral|rendition|updated|intro|main riff|basic riff|power chords|instrumental|made in japan)\b/i

function extractSongsterrState(html) {
  const payload = String(html).match(/<script\b[^>]*\bid=["']state["'][^>]*>([\s\S]*?)<\/script>/i)?.[1]
  if (!payload) throw new Error('Songsterr non ha restituito uno stato di ricerca leggibile.')
  return JSON.parse(payload)
}

function rankSongsterrCandidates(query, state) {
  const parsed = parseMusicBrainzQuery(query)
  const songs = state?.songs?.songs?.list
  if (!Array.isArray(songs)) return []
  const ranked = songs.flatMap((song) => {
    if (!song || !Number.isFinite(Number(song.songId)) || typeof song.title !== 'string' || typeof song.artist !== 'string') return []
    if (ALTERNATE_MARKERS.test(`${song.title} ${song.artist}`) && !ALTERNATE_MARKERS.test(query)) return []
    const guitarTracks = (Array.isArray(song.tracks) ? song.tracks : []).filter((track) => String(track?.hash ?? '').startsWith('guitar_'))
    if (!guitarTracks.length) return []
    const titleSimilarity = similarity(parsed.title, song.title)
    const artistSimilarity = parsed.artist ? similarity(parsed.artist, song.artist) : 0
    // A reference candidate is useful only when it is the same composition.
    // Token overlap is not enough: it previously admitted unrelated songs and
    // alternate arrangements that happened to share a few words.
    if (canonicalTitle(parsed.title) !== canonicalTitle(song.title)) return []
    if (parsed.artist && canonicalArtist(parsed.artist) !== canonicalArtist(song.artist)) return []
    const identityConfidence = parsed.artist
      ? clamp(titleSimilarity * .58 + artistSimilarity * .37 + .05)
      : clamp(titleSimilarity * .9 + .1)
    if (identityConfidence < .48) return []
    const primaryTrack = guitarTracks.slice().sort((left, right) => Number(right.views ?? 0) - Number(left.views ?? 0))[0]
    return [{
      id: `songsterr-${song.songId}`,
      provider: 'Songsterr',
      title: song.title,
      artist: song.artist,
      url: `https://www.songsterr.com/a/wsa/${slug(`${song.artist} ${song.title}`)}-tab-s${song.songId}`,
      identityConfidence: round3(identityConfidence),
      guitarTracks: guitarTracks.length,
      trackName: String(primaryTrack?.name || primaryTrack?.instrument || 'Guitar'),
      tuning: Array.isArray(primaryTrack?.tuning) ? primaryTrack.tuning.map(Number).filter(Number.isFinite) : [],
      difficulty: Number.isFinite(Number(primaryTrack?.difficulty)) ? Number(primaryTrack.difficulty) : null,
      downloadable: false,
      license: null,
      versionKind: 'studio',
      semanticFormat: null,
      accessMode: 'external-search',
      sourceFingerprint: `songsterr:${song.songId}`,
      provenance: { provider: 'Songsterr', sourceUrl: `https://www.songsterr.com/a/wsa/${slug(`${song.artist} ${song.title}`)}-tab-s${song.songId}`, license: null },
      coverage: Math.min(1, .55 + guitarTracks.length * .08),
      timingQuality: .55,
      providerIndependence: .8,
      matchReason: parsed.artist
        ? `titolo ${Math.round(titleSimilarity * 100)}% · artista ${Math.round(artistSimilarity * 100)}%`
        : `titolo ${Math.round(titleSimilarity * 100)}% · artista da confermare`,
    }]
  }).sort((left, right) => right.identityConfidence - left.identityConfidence || right.guitarTracks - left.guitarTracks)
  const unique = new Map()
  ranked.forEach((candidate) => {
    const key = `${canonicalArtist(candidate.artist)}|${canonicalTitle(candidate.title)}`
    if (!unique.has(key)) unique.set(key, candidate)
  })
  return [...unique.values()].slice(0, 8)
}

function buildReferencePortalCandidates(query) {
  const parsed = parseMusicBrainzQuery(query)
  const title = parsed.title || query
  const artist = parsed.artist || ''
  const encoded = encodeURIComponent(`${artist} ${title}`.trim())
  const gtpTabsSearch = encodeURIComponent(title.slice(0, 32))
  return [
    ['gtptabs', 'GtpTabs', `https://gtptabs.com/search/go.html?SearchForm%5BsearchString%5D=${gtpTabsSearch}&SearchForm%5BsearchIn%5D=tab&yt0=Find`],
    ['ultimate-guitar', 'Ultimate Guitar', `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encoded}`],
    ['musescore', 'MuseScore', `https://musescore.com/sheetmusic?text=${encoded}`],
    ['soundslice', 'Soundslice', `https://www.soundslice.com/search/?q=${encoded}`],
  ].map(([id, provider, url]) => ({
    id: `portal-${id}`,
    provider,
    title,
    artist,
    url,
    identityConfidence: 0,
    guitarTracks: 0,
    trackName: 'Risultati del provider',
    tuning: [],
    difficulty: null,
    downloadable: false,
    license: null,
    versionKind: 'unknown',
    semanticFormat: null,
    accessMode: 'external-search',
    sourceFingerprint: `portal:${id}:${encoded}`,
    provenance: { provider, sourceUrl: url, license: null },
    coverage: 0,
    timingQuality: 0,
    providerIndependence: .7,
    matchReason: 'ricerca esatta · scegli una versione studio verificata',
    candidateType: 'search',
  }))
}

function similarity(left, right) {
  const a = tokens(left)
  const b = tokens(right)
  if (!a.size || !b.size) return 0
  if ([...a].join(' ') === [...b].join(' ')) return 1
  const intersection = [...a].filter((token) => b.has(token)).length
  return (2 * intersection) / (a.size + b.size)
}

function tokens(value) {
  return new Set(String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean))
}

function canonicalTitle(value) {
  return normalized(value).replace(/\b(album|original|official|studio version)\b/g, ' ').replace(/\s+/g, ' ').trim()
}

function canonicalArtist(value) {
  return normalized(value).replace(/^the\s+/, '')
}

function normalized(value) {
  return String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function slug(value) { return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) || 'tab' }
function clamp(value) { return Math.max(0, Math.min(1, value)) }
function round3(value) { return Math.round(value * 1_000) / 1_000 }

module.exports = { extractSongsterrState, rankSongsterrCandidates, buildReferencePortalCandidates, canonicalTitle, canonicalArtist }
