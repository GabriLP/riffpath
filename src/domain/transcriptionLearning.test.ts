import { describe, expect, it } from 'vitest'
import { buildFingeringPreferences, readTranscriptionCorrections, recordTranscriptionCorrections } from './transcriptionLearning'
import type { TranscribedNote } from '../analysis/types'

function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }
}

const source: TranscribedNote = { startTimeSeconds: 1, durationSeconds: .4, pitchMidi: 60, amplitude: .8, pitchBends: [], string: 2, fret: 1, onsetGroup: 2 }

describe('local transcription learning', () => {
  it('stores only meaningful human corrections', () => {
    const storage = memoryStorage()
    expect(recordTranscriptionCorrections(storage, [source], [source])).toBe(0)
    expect(recordTranscriptionCorrections(storage, [source], [{ ...source, string: 3, fret: 5 }], 10)).toBe(1)
    expect(readTranscriptionCorrections(storage)).toEqual([expect.objectContaining({ pitchMidi: 60, correctedString: 3, correctedFret: 5, savedAt: 10 })])
  })

  it('turns repeated corrections into weighted fingering preferences', () => {
    const preferences = buildFingeringPreferences([
      { pitchMidi: 60, predictedString: 2, predictedFret: 1, correctedString: 3, correctedFret: 5, onsetDeltaSeconds: 0, durationDeltaSeconds: 0, savedAt: 2 },
      { pitchMidi: 60, predictedString: 2, predictedFret: 1, correctedString: 3, correctedFret: 5, onsetDeltaSeconds: 0, durationDeltaSeconds: 0, savedAt: 1 },
    ])
    expect(preferences).toEqual([expect.objectContaining({ pitchMidi: 60, string: 3, fret: 5 })])
    expect(preferences[0].weight).toBeGreaterThan(1)
  })
})
