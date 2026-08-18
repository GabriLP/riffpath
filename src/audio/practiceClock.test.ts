import { describe, expect, it } from 'vitest'
import { activeNoteIndex, beatFromElapsed, classifyTiming, millisecondsFromBeats } from './practiceClock'

describe('practice clock math', () => {
  it('keeps musical time independent from frame rate', () => {
    expect(beatFromElapsed(1, 120, 1)).toBe(2)
    expect(beatFromElapsed(2, 60, 0.5)).toBe(1)
  })

  it('converts beat distance to timing error', () => {
    expect(millisecondsFromBeats(0.25, 120, 1)).toBe(125)
  })

  it('classifies early, perfect and late notes', () => {
    expect(classifyTiming(-130).kind).toBe('early')
    expect(classifyTiming(50).kind).toBe('perfect')
    expect(classifyTiming(170).kind).toBe('late')
  })

  it('selects the temporally closest lesson note', () => {
    expect(activeNoteIndex([0, 1, 2, 4], 1.7)).toBe(2)
  })
})
