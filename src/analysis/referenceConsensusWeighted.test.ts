import { describe, expect, it } from 'vitest'
import { compareWithReferences, type ReferenceTab } from './referenceTab'
import type { TranscribedNote } from './types'

const audio: TranscribedNote[] = [{ startTimeSeconds: 0, durationSeconds: .4, pitchMidi: 40, amplitude: .9, pitchBends: [], string: null, fret: null }]
const tab = (string: number, fret: number): ReferenceTab => ({ title: 'Song', bpm: 120, notes: [{ beat: 0, durationBeats: 1, pitchMidi: 40, string, fret }] })

describe('confidence-weighted tab consensus', () => {
  it('prefers strong independent evidence over a low-quality numerical majority', () => {
    const result = compareWithReferences(audio, [
      { name: 'verified', tab: tab(6, 0), qualityWeight: 1, sourceFingerprint: 'verified' },
      { name: 'copy-a', tab: tab(5, 5), qualityWeight: .2, sourceFingerprint: 'copy-a' },
      { name: 'copy-b', tab: tab(5, 5), qualityWeight: .2, sourceFingerprint: 'copy-b' },
    ])
    expect(result?.consensusMatches[0]).toMatchObject({ string: 6, fret: 0, votes: 1 })
    expect(result?.consensusMatches[0].confidence).toBeGreaterThan(.7)
  })

  it('deduplicates two exports derived from the same source fingerprint', () => {
    const result = compareWithReferences(audio, [
      { name: 'weak export', tab: tab(5, 5), qualityWeight: .4, sourceFingerprint: 'same' },
      { name: 'better export', tab: tab(6, 0), qualityWeight: .9, sourceFingerprint: 'same' },
    ])
    expect(result?.sources).toHaveLength(1)
    expect(result?.consensusMatches[0]).toMatchObject({ string: 6, fret: 0 })
  })
})
