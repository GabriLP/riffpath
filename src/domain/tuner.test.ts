import { describe, expect, it } from 'vitest'
import { midiToFrequency, midiToNote, type PitchReading } from '../audio/pitch'
import { buildTunerMeasurement, centsFromFrequency, tunerTarget } from './tuner'

function reading(frequency: number, confidence = .96): PitchReading {
  const midi = Math.round(69 + 12 * Math.log2(frequency / 440))
  return { frequency, midi, note: midiToNote(midi), cents: 0, confidence, level: .08 }
}

describe('accurate tuner model', () => {
  it('maps all six standard strings from their real frequency', () => {
    expect([40, 45, 50, 55, 59, 64].map((midi) => tunerTarget(midiToFrequency(midi), 'standard').stringNumber)).toEqual([6, 5, 4, 3, 2, 1])
  })

  it('measures detuning relative to a configurable concert A', () => {
    expect(centsFromFrequency(442, 440)).toBeCloseTo(7.85, 1)
    expect(tunerTarget(442, 'chromatic', 442)).toMatchObject({ note: 'A4', frequency: 442 })
  })

  it('requires a stable series before declaring a string in tune', () => {
    const e2 = midiToFrequency(40)
    expect(buildTunerMeasurement(Array.from({ length: 4 }, () => reading(e2)), 'standard')?.status).toBe('settling')
    expect(buildTunerMeasurement(Array.from({ length: 7 }, () => reading(e2)), 'standard')).toMatchObject({ status: 'in-tune', stable: true, cents: 0 })
  })

  it('uses robust median cents and reports flat or sharp strings', () => {
    const e2 = midiToFrequency(40)
    const shifted = (cents: number) => e2 * 2 ** (cents / 1200)
    const flat = [-14, -13, -12, -13, -14, 22, -12].map((cents) => reading(shifted(cents)))
    const sharp = [11, 12, 13, 11, 12, 12].map((cents) => reading(shifted(cents)))
    expect(buildTunerMeasurement(flat, 'standard')).toMatchObject({ status: 'flat', cents: -13 })
    expect(buildTunerMeasurement(sharp, 'standard')).toMatchObject({ status: 'sharp', cents: 12 })
  })

  it('rejects weak or uncertain readings from the stability estimate', () => {
    const e2 = midiToFrequency(40)
    const samples = [reading(e2, .65), reading(e2, .7), reading(e2, .96)]
    expect(buildTunerMeasurement(samples, 'standard')).toMatchObject({ sampleCount: 1, status: 'settling' })
  })
})
