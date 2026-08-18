import { describe, expect, it } from 'vitest'
import { fretCandidates, mapNotesToFretboard } from './fretMapping'

describe('MIDI to guitar tablature mapping', () => {
  it('finds every standard position for middle C', () => {
    expect(fretCandidates(60)).toEqual([
      { string: 2, fret: 1 },
      { string: 3, fret: 5 },
      { string: 4, fret: 10 },
      { string: 5, fret: 15 },
      { string: 6, fret: 20 },
    ])
  })

  it('prefers a playable local movement across a phrase', () => {
    const notes = [40, 42, 43, 45].map((pitchMidi, index) => ({
      startTimeSeconds: index * 0.5,
      durationSeconds: 0.4,
      pitchMidi,
      amplitude: 0.8,
      pitchBends: [],
    }))
    expect(mapNotesToFretboard(notes).map(({ string, fret }) => [string, fret])).toEqual([
      [6, 0], [6, 2], [6, 3], [6, 5],
    ])
  })

  it('maps simultaneous chord tones to different strings', () => {
    const notes = [40, 47, 52].map((pitchMidi) => ({
      startTimeSeconds: 0, durationSeconds: .8, pitchMidi, amplitude: .8, pitchBends: [], onsetGroup: 0,
    }))
    const mapped = mapNotesToFretboard(notes)
    expect(new Set(mapped.map((note) => note.string)).size).toBe(3)
    expect(mapped.map(({ string, fret }) => [string, fret])).toEqual([[6, 0], [5, 2], [4, 2]])
  })

  it('marks onset groups that cannot fit on six strings for review', () => {
    const notes = [40, 41, 42, 43, 44, 45, 46].map((pitchMidi) => ({
      startTimeSeconds: 0, durationSeconds: .2, pitchMidi, amplitude: .8, pitchBends: [], onsetGroup: 0,
    }))
    const mapped = mapNotesToFretboard(notes)
    expect(mapped.every((note) => note.string === null && note.reviewReasons?.includes('unplayable'))).toBe(true)
  })

  it('can learn a preferred equivalent position from prior corrections', () => {
    const note = [{ startTimeSeconds: 0, durationSeconds: .4, pitchMidi: 60, amplitude: .8, pitchBends: [] }]
    const mapped = mapNotesToFretboard(note, [{ pitchMidi: 60, string: 3, fret: 5, weight: 8 }])
    expect(mapped[0]).toMatchObject({ string: 3, fret: 5 })
  })
})
