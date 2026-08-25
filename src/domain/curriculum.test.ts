import { describe, expect, it } from 'vitest'
import { curriculum, curriculumChapters, hasMasteredUnit, isUnitUnlocked, masteryChecks, nextUnit } from './curriculum'
import { chordMatches } from './chord'
import { totalBeats } from './lesson'

describe('curriculum progression', () => {
  it('unlocks units in sequence', () => {
    expect(isUnitUnlocked(0, new Set())).toBe(true)
    expect(isUnitUnlocked(1, new Set())).toBe(false)
    expect(isUnitUnlocked(1, new Set([curriculum[0].id]))).toBe(true)
  })

  it('returns the next unit', () => {
    expect(nextUnit(curriculum[0].id)?.id).toBe(curriculum[1].id)
  })

  it('requires both pitch accuracy and timing for mastery', () => {
    const unit = curriculum[3]
    expect(hasMasteredUnit(unit, { accuracy: 80, timingAverageMs: 160 })).toBe(true)
    expect(hasMasteredUnit(unit, { accuracy: 74, timingAverageMs: 160 })).toBe(false)
    expect(hasMasteredUnit(unit, { accuracy: 80, timingAverageMs: 181 })).toBe(false)
  })

  it('explains each mastery gate independently', () => {
    const unit = curriculum[0]
    expect(masteryChecks(unit, { accuracy: 80, timingAverageMs: 240, articulationAccuracy: 40 })).toEqual({ accuracy: true, timing: false, articulation: false, mastered: false })
    expect(masteryChecks(unit, { accuracy: 80, timingAverageMs: 180, articulationAccuracy: 70 })).toEqual({ accuracy: true, timing: true, articulation: true, mastered: true })
  })

  it('requires articulation evidence for technique-specific missions', () => {
    const palmMute = curriculum[5]
    expect(hasMasteredUnit(palmMute, { accuracy: 90, timingAverageMs: 120, articulationAccuracy: null })).toBe(false)
    expect(hasMasteredUnit(palmMute, { accuracy: 90, timingAverageMs: 120, articulationAccuracy: 80 })).toBe(true)
  })

  it('models power chords as root and fifth on adjacent strings', () => {
    const powerChord = curriculum.find((unit) => unit.id === 'power-chord-roots')!
    expect(powerChord.lesson.notes[0]).toMatchObject({
      requiredMidis: [40, 47],
      chordPositions: [
        { midi: 40, string: 6, fret: 0, role: 'root' },
        { midi: 47, string: 5, fret: 2, role: 'fifth' },
      ],
    })
  })

  it('models open chords as six-string shapes with essential pitch classes', () => {
    const openChords = curriculum.find((unit) => unit.id === 'open-chord-change')!
    expect(openChords.lesson.notes[0]).toMatchObject({
      chordName: 'Em', requiredPitchClasses: [4, 7, 11],
      chordPositions: expect.arrayContaining([
        { midi: 40, string: 6, fret: 0, role: 'root', finger: null },
        { midi: 55, string: 3, fret: 0, role: 'third', finger: null },
      ]),
    })
    expect(openChords.lesson.notes[2]).toMatchObject({ chordName: 'G', requiredPitchClasses: [7, 11, 2] })
  })

  it('starts chapter two with a complete G–D–Em–C loop', () => {
    const loop = curriculum.find((unit) => unit.id === 'four-chord-loop')!
    expect(curriculumChapters).toHaveLength(5)
    expect(loop).toMatchObject({ chapter: 2, order: 8, targetAccuracy: 78 })
    expect(loop.lesson.notes.map((note) => note.chordName)).toEqual(['G', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C'])
    expect(loop.lesson.notes.map((note) => note.beat)).toEqual([0, 2, 4, 6, 8, 10, 12, 14])
    expect(loop.lesson.notes.every((note) => note.duration === 2)).toBe(true)
    expect(totalBeats(loop.lesson)).toBe(16)
  })

  it('models D and C with the correct bass range and essential chord tones', () => {
    const loop = curriculum.find((unit) => unit.id === 'four-chord-loop')!
    const d = loop.lesson.notes[1]
    const c = loop.lesson.notes[3]
    expect(d).toMatchObject({ chordName: 'D', string: 4, requiredPitchClasses: [2, 6, 9] })
    expect(d.chordPositions?.map((position) => position.string)).toEqual([4, 3, 2, 1])
    expect(c).toMatchObject({ chordName: 'C', string: 5, requiredPitchClasses: [0, 4, 7] })
    expect(c.chordPositions?.map((position) => position.string)).toEqual([5, 4, 3, 2, 1])
    expect(chordMatches(d, [62, 66, 69])).toBe(true)
    expect(chordMatches(c, [60, 64, 67])).toBe(true)
    expect(chordMatches(c, [60, 67])).toBe(false)
  })

  it('builds quarter and eighth strumming from chord shapes already learned', () => {
    const quarters = curriculum.find((unit) => unit.id === 'steady-strumming')!
    const eighths = curriculum.find((unit) => unit.id === 'eighth-note-strumming')!
    expect(quarters).toMatchObject({ chapter: 2, order: 9, targetTimingMs: 170 })
    expect(quarters.lesson.notes).toHaveLength(16)
    expect(quarters.lesson.notes.map((note) => note.chordName)).toEqual([
      ...Array(4).fill('G'), ...Array(4).fill('D'), ...Array(4).fill('Em'), ...Array(4).fill('C'),
    ])
    expect(totalBeats(quarters.lesson)).toBe(16)
    expect(eighths).toMatchObject({ chapter: 2, order: 10, targetTimingMs: 150 })
    expect(eighths.lesson.notes.map((note) => note.beat)).toEqual(Array.from({ length: 16 }, (_, index) => index / 2))
    expect(eighths.lesson.notes.every((note) => note.duration === .5)).toBe(true)
    expect(totalBeats(eighths.lesson)).toBe(8)
  })

  it('maps the first arpeggio to playable strings inside each open chord', () => {
    const arpeggio = curriculum.find((unit) => unit.id === 'open-chord-arpeggio')!
    expect(arpeggio).toMatchObject({ chapter: 2, order: 11, targetAccuracy: 82 })
    expect(arpeggio.lesson.notes.map((note) => note.string)).toEqual([
      6, 5, 4, 3, 5, 4, 3, 2, 6, 5, 4, 3, 4, 3, 2, 1,
    ])
    expect(arpeggio.lesson.notes.map((note) => note.midi)).toEqual([
      40, 47, 52, 55, 48, 52, 55, 60, 43, 47, 50, 55, 50, 57, 62, 66,
    ])
    expect(totalBeats(arpeggio.lesson)).toBe(16)
  })

  it('starts chapter three with a two-bar syncopated power-chord groove', () => {
    const groove = curriculum.find((unit) => unit.id === 'syncopated-power-groove')!
    expect(groove).toMatchObject({ chapter: 3, order: 12, targetAccuracy: 84, targetTimingMs: 140 })
    expect(groove.lesson.notes.some((note) => note.beat % 1 === .5)).toBe(true)
    expect(groove.lesson.notes.every((note) => note.duration === .5)).toBe(true)
    expect(groove.lesson.notes.every((note) => note.requiredMidis?.length === 2)).toBe(true)
    expect(totalBeats(groove.lesson)).toBe(8)
  })

  it('continues through expressive technique and a mixed final riff', () => {
    expect(curriculum).toHaveLength(20)
    expect(curriculum.map((unit) => unit.order)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1))
    const slide = curriculum.find((unit) => unit.id === 'slide-control')!
    const hammer = curriculum.find((unit) => unit.id === 'hammer-on-control')!
    const pullOff = curriculum.find((unit) => unit.id === 'pull-off-control')!
    const bend = curriculum.find((unit) => unit.id === 'bend-target')!
    const finalRiff = curriculum.find((unit) => unit.id === 'mixed-technique-riff')!
    expect(slide.lesson.notes.some((note) => note.technique === 'slide')).toBe(true)
    expect(hammer.lesson.notes.some((note) => note.technique === 'hammer-on')).toBe(true)
    expect(pullOff.lesson.notes.some((note) => note.technique === 'pull-off')).toBe(true)
    expect(bend.lesson.notes.some((note) => note.technique === 'bend' && note.midi === 58 && note.fret === 2)).toBe(true)
    expect(new Set(finalRiff.lesson.notes.map((note) => note.technique))).toEqual(new Set(['palm-mute', 'hammer-on', 'pull-off', 'slide', undefined]))
  })
})
