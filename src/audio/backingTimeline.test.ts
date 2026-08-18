import { describe, expect, it } from 'vitest'
import { backingPlaybackWindow, countInDelaySeconds } from './backingTimeline'

describe('backing timeline', () => {
  it('maps lesson beats to the original audio offset', () => {
    expect(backingPlaybackWindow({ startTimeSeconds: 10, endTimeSeconds: 18 }, 4, 120, 30)).toEqual({
      offsetSeconds: 12,
      durationSeconds: 6,
    })
  })

  it('caps playback at the decoded audio boundary and rejects exhausted sections', () => {
    expect(backingPlaybackWindow({ startTimeSeconds: 10, endTimeSeconds: 22 }, 0, 120, 16)).toEqual({ offsetSeconds: 10, durationSeconds: 6 })
    expect(backingPlaybackWindow({ startTimeSeconds: 10, endTimeSeconds: 12 }, 4, 120, 30)).toBeNull()
  })

  it('scales count-in wall time with practice speed', () => {
    expect(countInDelaySeconds(4, 120, 1)).toBe(2)
    expect(countInDelaySeconds(4, 120, .5)).toBe(4)
  })
})
