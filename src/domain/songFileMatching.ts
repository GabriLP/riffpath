import type { SongCatalogEntry } from './songCatalog'

export type SongFileMatch = {
  song: SongCatalogEntry
  confidence: 'preferred' | 'exact' | 'strong'
}

export function normalizeSongFileName(value: string) {
  return value
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(official|audio|video|lyrics?|lyric|remaster(?:ed)?|hd|hq|explicit|album version)\b/g, ' ')
    .replace(/^\s*\d{1,3}[\s._-]+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim().replace(/\s+/g, ' ')
}

export function matchSongFile(fileName: string, catalog: readonly SongCatalogEntry[], preferredSongId?: string | null): SongFileMatch | null {
  if (preferredSongId) {
    const preferred = catalog.find((song) => song.id === preferredSongId)
    if (preferred) return { song: preferred, confidence: 'preferred' }
  }

  const candidate = normalizeSongFileName(fileName)
  if (!candidate) return null
  let best: { song: SongCatalogEntry; score: number; exact: boolean } | null = null
  for (const song of catalog) {
    const title = normalizeSongFileName(song.title)
    const artist = normalizeSongFileName(song.artist)
    const exact = candidate === title || candidate === `${artist} ${title}` || candidate === `${title} ${artist}`
    const titleTokens = title.split(' ').filter((token) => token.length > 1)
    const artistTokens = artist.split(' ').filter((token) => token.length > 2)
    const titleHits = titleTokens.filter((token) => candidate.split(' ').includes(token)).length
    const artistHits = artistTokens.filter((token) => candidate.split(' ').includes(token)).length
    const titleRatio = titleTokens.length ? titleHits / titleTokens.length : 0
    const artistRatio = artistTokens.length ? artistHits / artistTokens.length : 0
    const score = exact ? 10 : titleRatio * 3 + artistRatio + (candidate.includes(title) ? 2 : 0)
    if ((!best || score > best.score) && (exact || titleRatio === 1 || score >= 3.4)) best = { song, score, exact }
  }
  return best ? { song: best.song, confidence: best.exact ? 'exact' : 'strong' } : null
}

