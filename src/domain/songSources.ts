export type SongSourceLink = {
  id: 'spotify' | 'youtube-music' | 'bandcamp' | 'qobuz' | 'songsterr'
  label: string
  purpose: 'stream' | 'buy-file' | 'tab-reference'
  url: string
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
