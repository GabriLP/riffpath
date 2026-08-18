import { describe, expect, it } from 'vitest'
import { filterCatalog, songCatalog } from './songCatalog'
import { buildCoachPlan } from './coachEngine'

describe('song catalog and coach', () => {
  it('contains a broad personalized seed catalog', () => {
    expect(songCatalog.length).toBeGreaterThanOrEqual(50)
    expect(new Set(songCatalog.map((song) => song.artist)).size).toBeGreaterThanOrEqual(10)
  })

  it('filters by difficulty and technique', () => {
    const results = filterCatalog('', 1, 'single-notes')
    expect(results.length).toBeGreaterThan(0)
    expect(results.every((song) => song.difficulty === 1 && song.techniques.includes('single-notes'))).toBe(true)
  })

  it('builds a deterministic daily plan', () => {
    const first = buildCoachPlan(new Set(), [], '2026-08-07')
    const second = buildCoachPlan(new Set(), [], '2026-08-07')
    expect(first.song.id).toBe(second.song.id)
    expect(first.level).toBe(1)
    expect(first.blocks).toHaveLength(3)
  })
})
