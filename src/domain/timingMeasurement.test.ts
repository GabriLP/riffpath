import { describe, expect, it } from 'vitest'
import { measureExerciseTiming } from './timingMeasurement'

describe('exercise timing measurement', () => {
  it('removes only measured input/output path latency', () => {
    expect(measureExerciseTiming(42, 4, 18)).toEqual({
      rawDeltaMs: 42,
      inputLatencyMs: 4,
      outputLatencyMs: 18,
      hardwareOffsetMs: 22,
      effectiveDeltaMs: 20,
    })
  })

  it('does not invent a correction when a latency is unavailable', () => {
    expect(measureExerciseTiming(12, null, undefined).effectiveDeltaMs).toBe(12)
  })

  it('ignores invalid and negative latency values', () => {
    expect(measureExerciseTiming(12, -20, Number.NaN).hardwareOffsetMs).toBe(0)
  })

  it('prefers a verified loopback offset over driver estimates', () => {
    expect(measureExerciseTiming(42, 4, 18, 27).hardwareOffsetMs).toBe(27)
  })
})
