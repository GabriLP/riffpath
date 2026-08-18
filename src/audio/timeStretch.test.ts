import { describe, expect, it } from 'vitest'
import { crossfadeLoopTail, timeStretchChannels } from './timeStretch'

function sine(frequency: number, seconds: number, sampleRate: number) {
  return Float32Array.from({ length: seconds * sampleRate }, (_, index) => Math.sin(2 * Math.PI * frequency * index / sampleRate))
}

function zeroCrossingFrequency(samples: Float32Array, sampleRate: number) {
  let crossings = 0
  for (let index = 1; index < samples.length; index += 1) if (samples[index - 1] <= 0 && samples[index] > 0) crossings += 1
  return crossings / (samples.length / sampleRate)
}

describe('pitch-locked time stretch', () => {
  it('extends wall time while preserving the fundamental frequency', () => {
    const sampleRate = 12_000
    const output = timeStretchChannels([sine(220, 2, sampleRate)], .6)[0]
    expect(output.length / sampleRate).toBeCloseTo(2 / .6, 1)
    expect(zeroCrossingFrequency(output.subarray(sampleRate, output.length - sampleRate), sampleRate)).toBeCloseTo(220, -1)
  })

  it('keeps channels aligned and returns an exact copy at native speed', () => {
    const left = sine(110, 1, 8_000)
    const right = sine(220, 1, 8_000)
    const native = timeStretchChannels([left, right], 1)
    expect(native[0]).toEqual(left)
    expect(native[1]).toEqual(right)
    expect(native[0]).not.toBe(left)
  })

  it('blends the loop tail into its restart and reports the consumed prefix', () => {
    const channel = Float32Array.from([1, 1, 1, 1, -1, -1, -1, -1])
    expect(crossfadeLoopTail([channel], 0, 2)).toBe(2)
    expect(channel[7]).toBeGreaterThan(.9)
  })
})
