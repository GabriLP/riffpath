import { describe, expect, it } from 'vitest'
import { createWaveform, estimateTempo } from './audioAnalysis'

describe('offline audio analysis', () => {
  it('creates a bounded waveform overview', () => {
    const samples = Float32Array.from({ length: 1_000 }, (_, index) => Math.sin(index / 10) * 0.6)
    const waveform = createWaveform(samples, 20)
    expect(waveform).toHaveLength(20)
    expect(Math.max(...waveform)).toBeLessThanOrEqual(1)
    expect(Math.max(...waveform)).toBeGreaterThan(0.5)
  })

  it('estimates a steady 120 BPM pulse', () => {
    const sampleRate = 22_050
    const samples = new Float32Array(sampleRate * 12)
    const samplesPerBeat = Math.round(sampleRate * 0.5)
    for (let start = 0; start < samples.length; start += samplesPerBeat) {
      for (let index = 0; index < 1_000 && start + index < samples.length; index += 1) {
        samples[start + index] = Math.exp(-index / 120)
      }
    }
    expect(estimateTempo(samples, sampleRate)).toBeCloseTo(120, -1)
  })
})
