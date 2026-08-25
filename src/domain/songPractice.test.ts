import { describe, expect, it } from 'vitest'
import { starterLesson, totalBeats } from './lesson'
import { buildFullSongLesson, buildSongProjects, nextSongSection, personalCoachCue, readSongPractice, saveSongPractice } from './songPractice'

function memory() { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) } }
const personal = (id: string, start: number, savedAt = 1) => ({ savedAt, lesson: { ...starterLesson, id, title: `Song · ${id}`, sourceSection: { id, name: id, kind: 'riff' as const, startSeconds: start, endSeconds: start + 4, bars: 2 as const }, backingTrack: { audioId: 'audio', sourceName: 'song.wav', kind: 'original' as const, startTimeSeconds: start, endTimeSeconds: start + 4 } } })

describe('personal song practice', () => {
  it('persists safe loop and speed settings per section', () => {
    const storage = memory()
    saveSongPractice(storage, 'a', { speed: 130, loopStart: 3, loopEnd: 2, loopEnabled: true })
    expect(readSongPractice(storage, 'a')).toMatchObject({ speed: 110, loopStart: 3, loopEnd: 3.25, loopEnabled: true })
  })

  it('groups sections and recommends an unattempted one first', () => {
    const projects = buildSongProjects([personal('b', 8), personal('a', 0)], [{ lessonId: 'a', accuracy: 50 } as never])
    expect(projects[0].sections.map((item) => item.lesson.id)).toEqual(['a', 'b'])
    expect(projects[0].recommendedLessonId).toBe('b')
    expect(nextSongSection(projects, 'a')?.id).toBe('b')
    expect(projects[0].fullLesson.notes[0].beat).toBe(0)
    expect(projects[0].fullLesson.notes.at(-1)?.beat).toBeGreaterThan(8)
  })

  it('merges section notes into one full-song timeline', () => {
    const full = buildFullSongLesson('song', [personal('b', 8), personal('a', 0)])
    expect(full.id).toBe('song-full-song')
    expect(full.sourceSection).toBeUndefined()
    expect(full.backingTrack).toMatchObject({ startTimeSeconds: 0, endTimeSeconds: 12 })
    expect(full.notes.some((note) => note.beat > 9)).toBe(true)
  })

  it('keeps the transport alive through backing tails and rests', () => {
    const lesson = {
      ...starterLesson,
      notes: starterLesson.notes.slice(0, 1),
      bpm: 120,
      backingTrack: { audioId: 'audio', sourceName: 'song.wav', kind: 'original' as const, startTimeSeconds: 12, endTimeSeconds: 22 },
    }
    expect(totalBeats(lesson)).toBe(20)
  })

  it('turns weak notes into a measure-aligned practice target', () => {
    const lesson = { ...starterLesson, notes: starterLesson.notes.slice(0, 6) }
    const cue = personalCoachCue(lesson, [{ lessonId: lesson.id, accuracy: 55, timingAverageMs: 90, weakNoteIds: [lesson.notes[2].id], recommendedSpeed: 70 } as never])
    expect(cue.title).toContain('posizioni')
    expect(cue.suggestedLoop).toEqual({ start: 0, end: 4 })
  })
})
