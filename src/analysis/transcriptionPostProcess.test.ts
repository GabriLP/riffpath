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
})
