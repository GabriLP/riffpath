import { describe, expect, it } from 'vitest'
import { songCatalog } from './songCatalog'
import { buildSongJourney, journeyAlternatives } from './songJourney'

describe('contextual song journey', () => {
  it('orders every song from riff to full song and only then to solo', () => {
    const journey = buildSongJourney(songCatalog, 3)
    expect(journey.length).toBe(songCatalog.length)
    journey.forEach((entry) => {
      expect(entry.milestones[0].kind).toBe('riff')
      expect(entry.milestones.findIndex((milestone) => milestone.kind === 'solo'))
        .toBeGreaterThanOrEqual(entry.milestones.some((milestone) => milestone.kind === 'solo') ? 3 : -1)
      for (let index = 1; index < entry.milestones.length; index += 1) {
        expect(entry.milestones[index].difficulty).toBeGreaterThanOrEqual(entry.milestones[index - 1].difficulty)
      }
    })
  })

  it('offers an accessible Opeth excerpt before the complete song', () => {
    const harvest = buildSongJourney(songCatalog, 2).find((entry) => entry.song.title === 'Harvest')
    expect(harvest?.status).toBe('playable-now')
    expect(harvest?.milestone.kind).toBe('riff')
    expect(harvest?.milestone.scope).toContain('Arpeggio')
    expect(harvest?.nextMilestone?.kind).toBe('rhythm')
  })

  it('keeps Dream Theater as a visible project for an early beginner', () => {
    const pullMeUnder = buildSongJourney(songCatalog, 2).find((entry) => entry.song.title === 'Pull Me Under')
    expect(pullMeUnder?.status).toBe('project')
    expect(pullMeUnder?.milestone.scope).toContain('50%')
    expect(pullMeUnder?.milestones.at(-1)?.kind).toBe('solo')
  })

  it('ranks alternatives that train the current technique first', () => {
    const alternatives = journeyAlternatives(buildSongJourney(songCatalog, 2, 'string-crossing'), 'playable-now', 12)
    expect(alternatives.length).toBeGreaterThan(2)
    expect(alternatives.slice(0, 3).every((entry) => entry.song.techniques.includes('string-crossing'))).toBe(true)
  })
})
