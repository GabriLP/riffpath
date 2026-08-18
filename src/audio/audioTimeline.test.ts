import { describe, expect, it } from 'vitest'
import { performanceMsToBeat } from './audioTimeline'

describe('performance/audio timeline mapping', () => {
  it('maps captured performance timestamps onto musical beats', () => {
    expect(performanceMsToBeat(11_000, 10_000, 4, 120, 1)).toBe(6)
  })

  it('includes practice speed without changing the source BPM', () => {
    expect(performanceMsToBeat(12_000, 10_000, 8, 100, 0.6)).toBe(10)
  })

  it('maps events captured before the anchor to earlier beats', () => {
    expect(performanceMsToBeat(9_750, 10_000, 2, 120, 1)).toBe(1.5)
  })
})
