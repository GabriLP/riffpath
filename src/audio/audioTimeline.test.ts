import { describe, expect, it, vi } from 'vitest'
import { audioTimeToSchedulingPerformanceMs, performanceMsToBeat } from './audioTimeline'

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

  it('keeps the scoring anchor on the scheduling clock without output latency', () => {
    vi.spyOn(performance, 'now').mockReturnValue(5_000)
    const context = { currentTime: 10, getOutputTimestamp: () => ({ contextTime: 9.9, performanceTime: 5_000 }) } as unknown as AudioContext
    expect(audioTimeToSchedulingPerformanceMs(context, 10.25)).toBe(5_250)
    vi.restoreAllMocks()
  })
})
