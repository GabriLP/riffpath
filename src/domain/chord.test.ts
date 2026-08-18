import { describe, expect, it } from 'vitest'
import { chordMatches, chordRequirements, isChordTarget } from './chord'
import type { LessonNote } from './lesson'

const em: LessonNote = {
  id: 'em', name: 'E2', midi: 40, string: 6, fret: 0, beat: 0, duration: 1,
  chordName: 'Em', requiredPitchClasses: [4, 7, 11],
  chordPositions: [
    { midi: 40, string: 6, fret: 0, role: 'root' },
    { midi: 55, string: 3, fret: 0, role: 'third' },
    { midi: 47, string: 5, fret: 2, role: 'fifth' },
  ],
}

describe('chord requirements', () => {
  it('matches essential chord tones in any octave', () => {
    expect(isChordTarget(em)).toBe(true)
    expect(chordMatches(em, [52, 67, 71])).toBe(true)
  })

  it('reports the missing minor third', () => {
    const requirements = chordRequirements(em, [40, 47, 52, 59])
    expect(requirements.find((item) => item.role === 'third')).toMatchObject({ present: false, value: 7 })
    expect(chordMatches(em, [40, 47, 52, 59])).toBe(false)
  })
})
