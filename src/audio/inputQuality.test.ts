import { describe, expect, it } from 'vitest'
import { assessInputQuality, type InputQualitySample } from './inputQuality'

const samples = (level: number, confidence: number | null, count = 12): InputQualitySample[] =>
  Array.from({ length: count }, () => ({ level, confidence }))

describe('input quality', () => {
  it('distinguishes silence, weak, clean and excessively hot input', () => {
    expect(assessInputQuality(samples(.002, null)).status).toBe('silent')
    expect(assessInputQuality(samples(.02, .9)).status).toBe('weak')
    expect(assessInputQuality(samples(.18, .9)).status).toBe('good')
    expect(assessInputQuality(samples(.7, .9)).status).toBe('hot')
  })

  it('flags an audible signal whose pitch cannot be stabilized', () => {
    const noisy = [
      ...samples(.14, .2, 9),
      ...samples(.12, .85, 3),
    ]
    const quality = assessInputQuality(noisy)
    expect(quality.status).toBe('unstable')
    expect(quality.voicedRatio).toBeCloseTo(.25)
  })
})
