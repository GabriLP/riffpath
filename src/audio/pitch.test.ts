import { describe, expect, it } from 'vitest'
import { detectPitch, frequencyToMidi, midiToFrequency, midiToNote } from './pitch'

describe('pitch utilities', () => {
  it('maps concert A consistently', () => {
    expect(frequencyToMidi(440)).toBe(69)
    expect(midiToFrequency(69)).toBeCloseTo(440)
    expect(midiToNote(69)).toBe('A4')
  })

  it('detects a generated E2 guitar tone', () => {
    const sampleRate = 48_000
    const frequency = 82.4069
    const buffer = Float32Array.from({ length: 4096 }, (_, index) =>
      Math.sin((2 * Math.PI * frequency * index) / sampleRate) * 0.5,
    )
    const reading = detectPitch(buffer, sampleRate)
    expect(reading?.midi).toBe(40)
    expect(reading?.note).toBe('E2')
  })

  it('keeps the fundamental of a harmonic-rich, slightly noisy guitar-like tone', () => {
    const sampleRate = 48_000
    const frequency = 110
    let seed = 17
    const noise = () => {
      seed = (seed * 16_807) % 2_147_483_647
      return (seed / 2_147_483_647) * 2 - 1
    }
    const buffer = Float32Array.from({ length: 4096 }, (_, index) => {
      const phase = (2 * Math.PI * frequency * index) / sampleRate
      const envelope = Math.min(1, index / 180) * Math.exp(-index / 18_000)
      return envelope * (0.28 * Math.sin(phase) + 0.42 * Math.sin(phase * 2) + 0.16 * Math.sin(phase * 3) + noise() * 0.018)
    })

    const reading = detectPitch(buffer, sampleRate)
    expect(reading?.midi).toBe(45)
    expect(reading?.note).toBe('A2')
    expect(Math.abs(reading?.cents ?? 100)).toBeLessThan(8)
  })

  it('rejects deterministic broadband noise', () => {
    let seed = 23
    const buffer = Float32Array.from({ length: 4096 }, () => {
      seed = (seed * 48_271) % 2_147_483_647
      return (seed / 2_147_483_647 - 0.5) * 0.12
    })
    expect(detectPitch(buffer, 48_000)).toBeNull()
  })

  it('keeps an 8192-sample tuner window within two cents across standard tuning', () => {
    const sampleRate = 48_000
    for (const midi of [40, 45, 50, 55, 59, 64]) {
      for (const detuning of [-17, 0, 19]) {
        const frequency = midiToFrequency(midi) * 2 ** (detuning / 1200)
        const buffer = Float32Array.from({ length: 8192 }, (_, index) => {
          const phase = 2 * Math.PI * frequency * index / sampleRate
          return .34 * Math.sin(phase) + .18 * Math.sin(phase * 2) + .08 * Math.sin(phase * 3)
        })
        const reading = detectPitch(buffer, sampleRate)
        expect(reading?.midi).toBe(midi)
        expect(reading?.cents).toBeCloseTo(detuning, 0)
      }
    }
  })

  it('ignores silence', () => {
    expect(detectPitch(new Float32Array(4096), 48_000)).toBeNull()
  })
})
