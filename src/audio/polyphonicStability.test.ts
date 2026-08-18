import { describe, expect, it } from 'vitest'
import { advancePolyphonicStability, createPolyphonicStability } from './polyphonicStability'

describe('polyphonic stability', () => {
  it('rejects a transient frame and confirms a repeated chord', () => {
    const first = advancePolyphonicStability(createPolyphonicStability(), [40, 47], 250, 90)
    expect(first.publish).toBe(false)
    const second = advancePolyphonicStability(first.state, [40, 47, 52], 290, 90)
    expect(second.publish).toBe(true)
    expect(second.onset).toBe(true)
    expect(second.onsetAtPerformanceMs).toBe(90)
  })

  it('does not create another onset for the same sustained shape', () => {
    const first = advancePolyphonicStability(createPolyphonicStability(), [43, 50], 250, 90)
    const confirmed = advancePolyphonicStability(first.state, [43, 50], 290, 90)
    const sustained = advancePolyphonicStability(confirmed.state, [43, 50, 55], 340, 90)
    expect(sustained.publish).toBe(true)
    expect(sustained.onset).toBe(false)
  })

  it('accepts a fresh energy onset for a repeated chord', () => {
    const first = advancePolyphonicStability(createPolyphonicStability(), [40, 47], 250, 90)
    const confirmed = advancePolyphonicStability(first.state, [40, 47], 290, 90)
    const gated = advancePolyphonicStability(confirmed.state, [40, 47, 49, 52], 310, 300)
    expect(gated.publish).toBe(false)
    const candidate = advancePolyphonicStability(gated.state, [40, 47], 450, 300)
    const repeated = advancePolyphonicStability(candidate.state, [40, 47], 490, 300)
    expect(repeated.onset).toBe(true)
    expect(repeated.onsetAtPerformanceMs).toBe(300)
  })

  it('does not confirm a hybrid old/new chord inside the analysis window', () => {
    const initial = advancePolyphonicStability(createPolyphonicStability(), [40, 47, 52], 250, 80)
    const confirmed = advancePolyphonicStability(initial.state, [40, 47, 52], 290, 80)
    const hybridA = advancePolyphonicStability(confirmed.state, [43, 49, 51, 55], 330, 320)
    const hybridB = advancePolyphonicStability(hybridA.state, [43, 49, 51, 55], 370, 320)
    expect(hybridA.publish).toBe(false)
    expect(hybridB.publish).toBe(false)
    const fresh = advancePolyphonicStability(hybridB.state, [43, 47, 50, 55, 59, 67], 480, 320)
    const stable = advancePolyphonicStability(fresh.state, [43, 47, 50, 55, 59, 67], 520, 320)
    expect(stable.publish).toBe(true)
    expect(stable.onset).toBe(true)
    expect(stable.onsetAtPerformanceMs).toBe(320)
  })
})
