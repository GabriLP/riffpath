import { describe, expect, it } from 'vitest'
import { advanceArticulation, createArticulationTracker, evaluateArticulation, idealArticulationEvent, type ArticulationFrame } from './articulation'

function track(frames: ArticulationFrame[]) {
  let state = createArticulationTracker()
  const events = []
  for (const frame of frames) {
    const result = advanceArticulation(state, frame)
    state = result.state
    if (result.event) events.push(result.event)
  }
  return events
}

describe('articulation tracker', () => {
  it('measures the voiced duration and sustain of a ringing note', () => {
    const [event] = track([
      { capturedAtPerformanceMs: 0, midi: 40, level: .6 },
      { capturedAtPerformanceMs: 60, midi: 40, level: .56 },
      { capturedAtPerformanceMs: 120, midi: 40, level: .5 },
      { capturedAtPerformanceMs: 220, midi: null, level: .01 },
    ])
    expect(event.durationMs).toBe(120)
    expect(event.sustainRatio).toBeGreaterThan(.8)
    expect(event.decayDb).toBeGreaterThan(-2)
  })

  it('identifies the steep decay of a muted note', () => {
    const [event] = track([
      { capturedAtPerformanceMs: 0, midi: 40, level: .8 },
      { capturedAtPerformanceMs: 25, midi: 40, level: .18 },
      { capturedAtPerformanceMs: 55, midi: 40, level: .05 },
      { capturedAtPerformanceMs: 160, midi: null, level: .008 },
    ])
    expect(event.durationMs).toBe(55)
    expect(event.sustainRatio).toBeLessThan(.2)
    expect(event.decayDb).toBeLessThan(-14)
  })

  it('closes the previous event only after a stable pitch change', () => {
    const [event] = track([
      { capturedAtPerformanceMs: 10, midi: 40, level: .5 },
      { capturedAtPerformanceMs: 80, midi: 43, level: .45 },
      { capturedAtPerformanceMs: 91, midi: 43, level: .43 },
      { capturedAtPerformanceMs: 102, midi: 43, level: .4 },
    ])
    expect(event.midi).toBe(40)
    expect(event.endedAtPerformanceMs).toBe(10)
  })

  it('ignores a one-frame octave error without splitting the note', () => {
    const [event] = track([
      { capturedAtPerformanceMs: 0, midi: 40, level: .6 },
      { capturedAtPerformanceMs: 12, midi: 52, level: .55 },
      { capturedAtPerformanceMs: 24, midi: 40, level: .52 },
      { capturedAtPerformanceMs: 130, midi: null, level: .001 },
    ])
    expect(event.midi).toBe(40)
    expect(event.durationMs).toBe(24)
    expect(event.frameCount).toBe(2)
  })

  it('keeps measuring a decaying envelope when pitch briefly disappears', () => {
    const [event] = track([
      { capturedAtPerformanceMs: 0, midi: 40, level: .5 },
      { capturedAtPerformanceMs: 40, midi: 40, level: .3 },
      { capturedAtPerformanceMs: 80, midi: null, level: .08 },
      { capturedAtPerformanceMs: 120, midi: null, level: .03 },
      { capturedAtPerformanceMs: 220, midi: null, level: .001 },
    ])
    expect(event.durationMs).toBe(120)
    expect(event.frameCount).toBe(4)
  })

  it('evaluates sustained and muted articulation targets', () => {
    const sustained = idealArticulationEvent({ mode: 'sustain', label: 'suono aperto', targetAccuracy: 60, minDurationMs: 200, minSustainRatio: .4 }, 40, 100)
    const muted = idealArticulationEvent({ mode: 'muted', label: 'palm muting', targetAccuracy: 70, maxDurationMs: 320, maxSustainRatio: .4 }, 40, 100)
    expect(evaluateArticulation(sustained, { mode: 'sustain', label: 'suono aperto', targetAccuracy: 60, minDurationMs: 200, minSustainRatio: .4 })).toBe(true)
    expect(evaluateArticulation(muted, { mode: 'muted', label: 'palm muting', targetAccuracy: 70, maxDurationMs: 320, maxSustainRatio: .4 })).toBe(true)
    expect(evaluateArticulation(sustained, { mode: 'muted', label: 'palm muting', targetAccuracy: 70, maxDurationMs: 180, maxSustainRatio: .2 })).toBe(false)
  })
})
