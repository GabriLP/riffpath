import { describe, expect, it } from 'vitest'
import { durationToBeats, earliestPlayableSecond, normalizeSection, notesInSection, secondsToBeat } from './transcriptionEditing'

describe('transcription editing', () => {
  it('finds the earliest playable event in unsorted transcription output', () => {
    const notes = [12, .5, 0].map((startTimeSeconds, index) => ({
      startTimeSeconds, durationSeconds: .2, pitchMidi: 40, amplitude: .5,
      pitchBends: [], string: index === 2 ? null : 6, fret: index === 2 ? null : 0,
    }))
    expect(earliestPlayableSecond(notes)).toBe(.5)
  })
  it('keeps a fixed musical section inside the song boundary', () => {
    expect(normalizeSection(29, 16, 120, 30)).toEqual({ startSeconds: 22, endSeconds: 30 })
    expect(normalizeSection(-4, 8, 60, 20)).toEqual({ startSeconds: 0, endSeconds: 8 })
  })

  it('selects notes by onset and excludes the end boundary', () => {
    const notes = [0.9, 1, 2.99, 3].map((startTimeSeconds) => ({
      startTimeSeconds, durationSeconds: .2, pitchMidi: 40, amplitude: .5,
      pitchBends: [], string: 6, fret: 0,
    }))
    expect(notesInSection(notes, { startSeconds: 1, endSeconds: 3 }).map((note) => note.startTimeSeconds)).toEqual([1, 2.99])
  })

  it('quantizes onset and duration using the chosen musical grid', () => {
    expect(secondsToBeat(1.26, 1, 120, .25)).toBe(.5)
    expect(durationToBeats(.23, 120, .5)).toBe(.5)
    expect(secondsToBeat(1.26, 1, 120, 'free')).toBe(.52)
  })
})
