import { describe, expect, it } from 'vitest'
import { lessonFromTranscription } from './lesson'

describe('lessonFromTranscription', () => {
  it('quantizes playable notes inside the selected section', () => {
    const lesson = lessonFromTranscription({
      title: 'Demo',
      bpm: 120,
      notes: [
        { startTimeSeconds: 1, durationSeconds: 0.45, pitchMidi: 40, amplitude: 0.8, pitchBends: [], string: 6, fret: 0 },
        { startTimeSeconds: 1.52, durationSeconds: 0.24, pitchMidi: 43, amplitude: 0.7, pitchBends: [], string: 6, fret: 3, technique: 'slide' },
        { startTimeSeconds: 18, durationSeconds: 0.5, pitchMidi: 45, amplitude: 0.7, pitchBends: [], string: 6, fret: 5 },
      ],
      section: { startSeconds: 1, endSeconds: 17 },
      grid: .5,
    })

    expect(lesson.bpm).toBe(120)
    expect(lesson.notes).toHaveLength(2)
    expect(lesson.notes.map(({ beat, duration }) => [beat, duration])).toEqual([[0, 1], [1, 0.5]])
    expect(lesson.notes[1].technique).toBe('slide')
  })

  it('uses the selected section boundary as beat zero', () => {
    const lesson = lessonFromTranscription({
      title: 'Ritornello', bpm: 120, grid: .25,
      section: { startSeconds: 10, endSeconds: 14 },
      notes: [
        { startTimeSeconds: 9.9, durationSeconds: .2, pitchMidi: 40, amplitude: .9, pitchBends: [], string: 6, fret: 0 },
        { startTimeSeconds: 10.24, durationSeconds: .26, pitchMidi: 43, amplitude: .8, pitchBends: [], string: 6, fret: 3 },
      ],
    })
    expect(lesson.notes).toHaveLength(1)
    expect(lesson.notes[0]).toMatchObject({ beat: .5, duration: .5 })
    expect(lesson.subtitle).toContain('00:10–00:14')
  })
})
