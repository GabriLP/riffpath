import { describe, expect, it } from 'vitest'
// @ts-expect-error Electron's runtime helper is intentionally CommonJS.
import { parseMusicBrainzQuery, rankMusicBrainzCandidates } from '../../electron/musicbrainzIdentity.cjs'

describe('MusicBrainz identity guard', () => {
  it('splits artist-title queries and preserves alternate intent', () => {
    expect(parseMusicBrainzQuery('Rage Against the Machine - Killing in the Name')).toMatchObject({
      artist: 'Rage Against the Machine', title: 'Killing in the Name', alternateIntent: false,
    })
    expect(parseMusicBrainzQuery('Killing in the Name live by Rage Against the Machine').alternateIntent).toBe(true)
  })

  it('ranks the canonical recording ahead of live and similarly named variants', () => {
    const results = rankMusicBrainzCandidates('Rage Against the Machine - Killing in the Name', [
      { id: 'live', title: 'Killing in the Name', disambiguation: 'live', score: 100, 'artist-credit': [{ name: 'Rage Against the Machine' }], 'first-release-date': '1999-01-01' },
      { id: 'canonical', title: 'Killing in the Name', disambiguation: '', score: 96, 'artist-credit': [{ name: 'Rage Against the Machine' }], 'first-release-date': '1992-11-03' },
      { id: 'wrong', title: 'Killing Machine', disambiguation: '', score: 100, 'artist-credit': [{ name: 'Other Artist' }], 'first-release-date': '2001' },
    ])
    const typed = results as Array<{ id: string; alternateVersion: boolean; identityConfidence: number }>
    expect(typed[0].id).toBe('canonical')
    expect(typed.find((item) => item.id === 'live')).toMatchObject({ alternateVersion: true })
    expect(typed.find((item) => item.id === 'wrong')?.identityConfidence).toBeLessThan(.82)
  })

  it('recognizes an album release and rejects a compilation-only recording', () => {
    const results = rankMusicBrainzCandidates('Artist - Song', [
      { id: 'album', title: 'Song', score: 90, 'first-release-date': '2001', 'artist-credit': [{ name: 'Artist' }], 'release-list': [{ title: 'The Album', 'release-group': { 'primary-type': 'Album', 'secondary-type-list': [] } }] },
      { id: 'compilation', title: 'Song', score: 100, 'first-release-date': '2015', 'artist-credit': [{ name: 'Artist' }], 'release-list': [{ title: 'Greatest Hits', 'release-group': { 'primary-type': 'Album', 'secondary-type-list': ['Compilation'] } }] },
    ])
    const typed = results as Array<{ id: string; albumLikely: boolean; releaseTitle: string | null; releaseType: string | null }>
    expect(typed.find((item) => item.id === 'album')).toMatchObject({ albumLikely: true, releaseTitle: 'The Album', releaseType: 'Album' })
    expect(typed.find((item) => item.id === 'compilation')?.albumLikely).toBe(false)
  })
})
