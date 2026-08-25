export type SongSourceLink = {
  id: 'spotify' | 'youtube-music' | 'bandcamp' | 'qobuz' | 'songsterr'
  label: string
  purpose: 'stream' | 'buy-file' | 'tab-reference'
  url: string
}

export type TabReferenceLink = {
  id: 'songsterr' | 'ultimate-guitar' | 'musescore' | 'soundslice'
  label: string
  url: string
  note: string
}

export function buildSongSourceLinks(title: string, artist: string): SongSourceLink[] {
  const encoded = encodeURIComponent(`${artist} ${title}`.trim())
  return [
    { id: 'spotify', label: 'Spotify', purpose: 'stream', url: `https://open.spotify.com/search/${encoded}` },
    { id: 'youtube-music', label: 'YouTube Music', purpose: 'stream', url: `https://music.youtube.com/search?q=${encoded}` },
    { id: 'bandcamp', label: 'Bandcamp', purpose: 'buy-file', url: `https://bandcamp.com/search?q=${encoded}` },
    { id: 'qobuz', label: 'Qobuz', purpose: 'buy-file', url: `https://www.qobuz.com/search?q=${encoded}` },
    { id: 'songsterr', label: 'Cerca tablatura', purpose: 'tab-reference', url: `https://www.songsterr.com/?pattern=${encoded}` },
  ]
}

/**
 * External search hand-offs for tab discovery.  RiffPath intentionally opens
 * the source instead of scraping or silently copying protected arrangements;
 * the user can export a licensed MusicXML file and validate it in the editor.
 */
export function buildTabReferenceLinks(title: string, artist: string): TabReferenceLink[] {
  const encoded = encodeURIComponent(`${artist} ${title}`.trim())
  return [
    { id: 'songsterr', label: 'Songsterr', url: `https://www.songsterr.com/?pattern=${encoded}`, note: 'tab interattive e ritmo' },
    { id: 'ultimate-guitar', label: 'Ultimate Guitar', url: `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encoded}`, note: 'versioni e voti della community' },
    { id: 'musescore', label: 'MuseScore', url: `https://musescore.com/sheetmusic?text=${encoded}`, note: 'spartiti esportabili' },
    { id: 'soundslice', label: 'Soundslice', url: `https://www.soundslice.com/search/?q=${encoded}`, note: 'tab sincronizzate e didattica' },
  ]
}
