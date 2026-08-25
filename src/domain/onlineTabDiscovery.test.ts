import { describe, expect, it } from 'vitest'

// @ts-expect-error CommonJS helper is loaded by Electron too.
import discovery from '../../electron/onlineTabDiscovery.cjs'

const { extractSongsterrState, rankSongsterrCandidates, buildReferencePortalCandidates } = discovery

describe('online tab discovery', () => {
  it('extracts and ranks the album-song identity while rejecting live and covers', () => {
    const html = `<script id="state" type="application/json">${JSON.stringify({ songs: { songs: { list: [
      { songId: 10, artist: 'Deep Purple', title: 'Smoke on the Water', tracks: [{ hash: 'guitar_main', instrument: 'Distortion Guitar', views: 100 }] },
      { songId: 11, artist: 'Deep Purple', title: 'Smoke on the Water Live', tracks: [{ hash: 'guitar_live', views: 200 }] },
      { songId: 12, artist: 'Random Band', title: 'Smoke on the Water Cover', tracks: [{ hash: 'guitar_cover' }] },
    ] } } })}</script>`
    const results = rankSongsterrCandidates('Deep Purple - Smoke on the Water', extractSongsterrState(html))
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ id: 'songsterr-10', artist: 'Deep Purple', downloadable: false })
    expect(results[0].identityConfidence).toBeGreaterThan(.95)
  })

  it('requires a guitar track', () => {
    const state = { songs: { songs: { list: [{ songId: 1, artist: 'Deep Purple', title: 'Smoke on the Water', tracks: [{ hash: 'bass_main' }] }] } } }
    expect(rankSongsterrCandidates('Deep Purple - Smoke on the Water', state)).toEqual([])
  })

  it('rejects different songs even when several title tokens overlap', () => {
    const state = { songs: { songs: { list: [
      { songId: 1, artist: 'Deep Purple', title: 'Smoke Gets in Your Eyes', tracks: [{ hash: 'guitar_main' }] },
      { songId: 2, artist: 'Other Band', title: 'Smoke on the Water', tracks: [{ hash: 'guitar_main' }] },
      { songId: 3, artist: 'Deep Purple', title: 'Smoke on the Water (Album)', tracks: [{ hash: 'guitar_main' }] },
    ] } } }
    expect(rankSongsterrCandidates('Deep Purple - Smoke on the Water', state).map((item: { id: string }) => item.id)).toEqual(['songsterr-3'])
  })

  it('offers multiple provider hand-offs without pretending they are verified matches', () => {
    const results = buildReferencePortalCandidates('Deep Purple - Smoke on the Water')
    expect(results.map((item: { provider: string }) => item.provider)).toEqual(['GtpTabs', 'Ultimate Guitar', 'MuseScore', 'Soundslice'])
    expect(results.every((item: { candidateType: string; identityConfidence: number }) => item.candidateType === 'search' && item.identityConfidence === 0)).toBe(true)
    expect(results[0].url).toContain('gtptabs.com/search/go.html')
  })
})
