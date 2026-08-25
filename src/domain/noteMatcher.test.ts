import { describe, expect, it } from 'vitest'
import { matchPlayedChord, matchPlayedNote } from './noteMatcher'
import type { LessonNote } from './lesson'

const notes: LessonNote[] = [
  { id: 'a', name: 'E2', midi: 40, string: 6, fret: 0, beat: 0, duration: 1 },
  { id: 'b', name: 'G2', midi: 43, string: 6, fret: 3, beat: 1, duration: 1 },
]

describe('note event matcher', () => {
  it('prefers the correct pitch inside overlapping timing windows', () => {
    const result = matchPlayedNote({ notes, playedMidi: 43, beat: 0.45, bpm: 120, speed: 1, consumedIds: new Set() })
    expect(result?.note.id).toBe('b')
    expect(result?.deltaMs).toBe(-275)
  })

  it('does not match notes already consumed', () => {
    const result = matchPlayedNote({ notes, playedMidi: 40, beat: 0.5, bpm: 120, speed: 1, consumedIds: new Set(['a']) })
    expect(result?.note.id).toBe('b')
    expect(result?.correctPitch).toBe(false)
  })

  it('returns null outside the scoring window', () => {
    expect(matchPlayedNote({ notes, playedMidi: 40, beat: 8, bpm: 120, speed: 1, consumedIds: new Set() })).toBeNull()
  })

  it('attributes a wrong note to the nearest target instead of a distant equal pitch', () => {
    const sequence: LessonNote[] = [
      { id: 'e1', name: 'E2', midi: 40, string: 6, fret: 0, beat: 0, duration: .5 },
      { id: 'g', name: 'G2', midi: 43, string: 6, fret: 3, beat: .5, duration: .5 },
      { id: 'e2', name: 'E2', midi: 40, string: 6, fret: 0, beat: 1, duration: .5 },
    ]
    const result = matchPlayedNote({ notes: sequence, playedMidi: 40, beat: .52, bpm: 120, speed: 1, consumedIds: new Set() })
    expect(result).toMatchObject({ note: { id: 'g' }, correctPitch: false })
    expect(result?.deltaMs).toBeCloseTo(10)
  })
})

describe('chord event matcher', () => {
  const chordNotes: LessonNote[] = [
    { id: 'e5', name: 'E2', midi: 40, string: 6, fret: 0, beat: 0, duration: 1, requiredMidis: [40, 47] },
    { id: 'g5', name: 'G2', midi: 43, string: 6, fret: 3, beat: 1, duration: 1, requiredMidis: [43, 50] },
    { id: 'em', name: 'E2', midi: 40, string: 6, fret: 0, beat: 2, duration: 1, requiredPitchClasses: [4, 7, 11] },
  ]

  it('requires both root and fifth while allowing the octave', () => {
    const complete = matchPlayedChord({ notes: chordNotes, playedMidis: [40, 47, 52], beat: 0, bpm: 120, speed: 1, consumedIds: new Set() })
    expect(complete).toMatchObject({ correctPitch: true, missingMidis: [] })
    const rootOnly = matchPlayedChord({ notes: chordNotes, playedMidis: [40], beat: 0, bpm: 120, speed: 1, consumedIds: new Set() })
    expect(rootOnly).toMatchObject({ correctPitch: false, missingMidis: [47] })
  })

  it('keeps chord targets out of the monophonic matcher', () => {
    expect(matchPlayedNote({ notes: chordNotes, playedMidi: 40, beat: 0, bpm: 120, speed: 1, consumedIds: new Set() })).toBeNull()
  })

  it('matches open chords by essential pitch class across octaves', () => {
    const complete = matchPlayedChord({ notes: chordNotes, playedMidis: [52, 55, 59, 64], beat: 2, bpm: 60, speed: 1, consumedIds: new Set() })
    expect(complete).toMatchObject({ correctPitch: true, missingMidis: [], missingPitchClasses: [] })
    const incomplete = matchPlayedChord({ notes: chordNotes, playedMidis: [52, 59, 64], beat: 2, bpm: 60, speed: 1, consumedIds: new Set() })
    expect(incomplete).toMatchObject({ correctPitch: false, missingPitchClasses: [7] })
  })
})
