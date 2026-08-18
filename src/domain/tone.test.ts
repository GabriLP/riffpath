import { describe, expect, it } from 'vitest'
import { analyzeToneProfile, estimateMonitoringLatencyMs, makeDriveCurve, tonePresets } from './tone'

describe('tone engine domain', () => {
  it('defines safe and increasingly saturated presets', () => {
    expect(Object.keys(tonePresets)).toEqual(['clean', 'crunch', 'high-gain'])
    expect(tonePresets.clean.drive).toBeLessThan(tonePresets.crunch.drive)
    expect(tonePresets.crunch.drive).toBeLessThan(tonePresets['high-gain'].drive)
    expect(tonePresets['high-gain'].outputGain).toBeLessThan(tonePresets.clean.outputGain)
  })

  it('creates a bounded symmetric waveshaper curve', () => {
    const curve = makeDriveCurve(8, 1024)
    expect(curve).toHaveLength(1024)
    expect(curve[0]).toBeCloseTo(-1, 3)
    expect(curve.at(-1)).toBeCloseTo(1, 3)
    expect(curve[256]).toBeCloseTo(-curve[767], 2)
  })

  it('classifies a dynamic clean signal below a dense saturated one', () => {
    const sampleRate = 22_050
    const clean = Float32Array.from({ length: sampleRate * 4 }, (_, index) => {
      const phase = (index % sampleRate) / sampleRate
      const envelope = phase < .55 ? Math.exp(-phase * 7) * .9 : .002
      return Math.sin(2 * Math.PI * 220 * index / sampleRate) * envelope
    })
    const saturated = Float32Array.from({ length: sampleRate * 4 }, (_, index) => {
      const wave = Math.sin(2 * Math.PI * 110 * index / sampleRate) + .55 * Math.sin(2 * Math.PI * 330 * index / sampleRate)
      return Math.tanh(wave * 9) * .72
    })
    expect(analyzeToneProfile(clean, sampleRate).preset).toBe('clean')
    expect(analyzeToneProfile(saturated, sampleRate).preset).toBe('high-gain')
  })

  it('estimates input, render and output latency together', () => {
    expect(estimateMonitoringLatencyMs({ deviceLatencyMs: 4, baseLatencySeconds: .006, outputLatencySeconds: .008, sampleRate: 48_000 })).toBe(20.7)
  })
})
