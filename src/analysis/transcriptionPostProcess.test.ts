import { describe, expect, it } from 'vitest'
import { refineTranscription, type RawTranscribedNote } from './transcriptionPostProcess'

const note = (patch: Partial<RawTranscribedNote> = {}): RawTranscribedNote => ({
  startTimeSeconds: 0, durationSeconds: .2, pitchMidi: 40, amplitude: .75, pitchBends: [], ...patch,
})

describe('guitar transcription post-processing', () => {
  it('removes pitches outside a 24-fret guitar and invalid events', () => {
    const result = refineTranscription([
      note({ pitchMidi: 39 }), note({ pitchMidi: 40 }), note({ pitchMidi: 88 }),
      note({ pitchMidi: 89 }), note({ durationSeconds: Number.NaN }),
    ])
    expect(result.map((item) => item.pitchMidi)).toEqual([40, 88])
  })

  it('merges fragmented detections of the same sustained pitch', () => {
    const result = refineTranscription([
      note({ startTimeSeconds: 1, durationSeconds: .2, pitchMidi: 45 }),
      note({ startTimeSeconds: 1.21, durationSeconds: .2, pitchMidi: 45, amplitude: .6 }),
    ])
    expect(result).toHaveLength(1)
    expect(result[0].durationSeconds).toBeCloseTo(.41)
  })

  it('groups near-simultaneous chord tones and flags uncertain notes', () => {
    const result = refineTranscription([
      note({ startTimeSeconds: 2, pitchMidi: 40 }),
      note({ startTimeSeconds: 2.028, pitchMidi: 47 }),
      note({ startTimeSeconds: 2.04, pitchMidi: 52, amplitude: .22, durationSeconds: .045 }),
    ])
    expect(new Set(result.map((item) => item.onsetGroup)).size).toBe(1)
    expect(result[2].confidence).toBeLessThan(.55)
    expect(result[2].reviewReasons).toEqual(expect.arrayContaining(['weak', 'short']))
  })

  it('combines independent model confidence with activation strength', () => {
    const reliable = refineTranscription([note({ confidence: .94 })])[0]
    const doubtful = refineTranscription([note({ confidence: .24 })])[0]
    expect(reliable.confidence).toBeGreaterThan(doubtful.confidence ?? 1)
    expect(doubtful.reviewReasons).toContain('low-model-confidence')
  })

  it('keeps the six strongest events in an impossible onset cluster', () => {
    const result = refineTranscription(Array.from({ length: 8 }, (_, index) => note({
      pitchMidi: 40 + index,
      amplitude: .3 + index * .07,
      confidence: .25 + index * .09,
    })))
    expect(result).toHaveLength(6)
    expect(result.map((item) => item.pitchMidi)).toEqual([42, 43, 44, 45, 46, 47])
    expect(result.every((item) => item.reviewReasons?.includes('crowded-onset'))).toBe(true)
  })
})
