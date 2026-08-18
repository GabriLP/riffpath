import { describe, expect, it } from 'vitest'
import { lessonFromTranscription } from './lesson'

describe('polyphonic lesson import', () => {
  it('preserves simultaneous guitar notes as a playable chord shape', () => {
    const lesson = lessonFromTranscription({
      title: 'Power riff', bpm: 120, grid: .25,
      section: { startSeconds: 0, endSeconds: 4 },
      notes: [
        { startTimeSeconds: 0, durationSeconds: .5, pitchMidi: 40, amplitude: .9, pitchBends: [], string: 6, fret: 0, onsetGroup: 0 },
        { startTimeSeconds: .02, durationSeconds: .5, pitchMidi: 47, amplitude: .8, pitchBends: [], string: 5, fret: 2, onsetGroup: 0 },
        { startTimeSeconds: .03, durationSeconds: .5, pitchMidi: 52, amplitude: .75, pitchBends: [], string: 4, fret: 2, onsetGroup: 0 },
      ],
    })
    expect(lesson.notes).toHaveLength(1)
    expect(lesson.notes[0]).toMatchObject({ chordName: 'E5', requiredMidis: [40, 47, 52] })
    expect(lesson.notes[0].chordPositions?.map(({ string, fret }) => [string, fret])).toEqual([[6, 0], [5, 2], [4, 2]])
  })
})
