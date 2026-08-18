import { describe, expect, it } from 'vitest'
import { centeredFramePerformanceMs, rmsLevel } from './audioFrame'

describe('audio frame measurements', () => {
  it('timestamps a frame at the center of its analysis window', () => {
    expect(centeredFramePerformanceMs(1_000, 2_048, 48_000)).toBeCloseTo(978.6667, 3)
  })

  it('calculates RMS even when no pitch can be detected', () => {
    expect(rmsLevel(Float32Array.from([1, -1, 1, -1]))).toBe(1)
    expect(rmsLevel(new Float32Array())).toBe(0)
  })
})
