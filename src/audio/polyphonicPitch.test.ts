import { describe, expect, it } from 'vitest'
import { detectPolyphonicPitches } from './polyphonicPitch'
import { midiToFrequency } from './pitch'

const sampleRate = 48_000

function guitarSignal(midis: number[], harmonic = false) {
  const samples = new Float32Array(8192)
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate
    let value = 0
    for (const midi of midis) {
      const frequency = midiToFrequency(midi)
      value += Math.sin(2 * Math.PI * frequency * time)
      if (harmonic) {
        value += .32 * Math.sin(2 * Math.PI * frequency * 2 * time)
        value += .17 * Math.sin(2 * Math.PI * frequency * 3 * time)
      }
    }
    samples[index] = value * .16 / midis.length
  }
  return samples
}

describe('polyphonic pitch detector', () => {
  it('finds root, fifth and octave in an E5 shape', () => {
    const midis = detectPolyphonicPitches(guitarSignal([40, 47, 52]), sampleRate).map((pitch) => pitch.midi)
    expect(midis).toEqual(expect.arrayContaining([40, 47, 52]))
  })

  it('keeps root and fifth visible with guitar-like harmonics', () => {
    const midis = detectPolyphonicPitches(guitarSignal([43, 50], true), sampleRate).map((pitch) => pitch.midi)
    expect(midis).toEqual(expect.arrayContaining([43, 50]))
    expect(midis).not.toContain(62)
  })

  it('keeps the essential tones of an open E minor chord', () => {
    const midis = detectPolyphonicPitches(guitarSignal([40, 47, 52, 55, 59, 64], true), sampleRate).map((pitch) => pitch.midi)
    const pitchClasses = new Set(midis.map((midi) => midi % 12))
    expect([...pitchClasses]).toEqual(expect.arrayContaining([4, 7, 11]))
  })

  it('keeps the essential tones of an open G major chord', () => {
    const midis = detectPolyphonicPitches(guitarSignal([43, 47, 50, 55, 59, 67], true), sampleRate).map((pitch) => pitch.midi)
    const pitchClasses = new Set(midis.map((midi) => midi % 12))
    expect([...pitchClasses]).toEqual(expect.arrayContaining([7, 11, 2]))
  })

  it('does not invent a fifth for a clean single note', () => {
    const midis = detectPolyphonicPitches(guitarSignal([40]), sampleRate).map((pitch) => pitch.midi)
    expect(midis).toContain(40)
    expect(midis).not.toContain(47)
  })

  it('rejects silence', () => {
    expect(detectPolyphonicPitches(new Float32Array(8192), sampleRate)).toEqual([])
  })
})
