import { describe, expect, it } from 'vitest'
import { deletePersonalLesson, isBackingAudioReferenced, readPersonalLessons, savePersonalLesson, savePersonalLessons } from './personalLessons'
import { starterLesson } from './lesson'

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

describe('personal lessons persistence', () => {
  it('saves, replaces and deletes lessons without duplicates', () => {
    const storage = memoryStorage()
    expect(savePersonalLesson(storage, starterLesson, 10)).toHaveLength(1)
    expect(savePersonalLesson(storage, { ...starterLesson, title: 'Aggiornata' }, 20)).toHaveLength(1)
    expect(readPersonalLessons(storage)[0]).toMatchObject({ savedAt: 20, lesson: { title: 'Aggiornata' } })
    expect(deletePersonalLesson(storage, starterLesson.id)).toEqual([])
  })

  it('ignores damaged or incomplete saved data', () => {
    expect(readPersonalLessons(memoryStorage({ 'riffpath-personal-lessons-v1': '{bad' }))).toEqual([])
    expect(readPersonalLessons(memoryStorage({ 'riffpath-personal-lessons-v1': '[{"savedAt":1}]' }))).toEqual([])
  })

  it('saves a section batch in one operation', () => {
    const storage = memoryStorage()
    const first = { ...starterLesson, id: 'intro', title: 'Brano · Intro' }
    const second = { ...starterLesson, id: 'chorus', title: 'Brano · Ritornello' }
    const saved = savePersonalLessons(storage, [first, second], 123)
    expect(saved.map((item) => item.lesson.id)).toEqual(['intro', 'chorus'])
    expect(saved.every((item) => item.savedAt === 123)).toBe(true)
  })

  it('tracks shared backing audio references', () => {
    const shared = { ...starterLesson, backingTrack: { audioId: 'shared', sourceName: 'song.wav', kind: 'original' as const, startTimeSeconds: 0, endTimeSeconds: 4 } }
    const lessons = [{ lesson: shared, savedAt: 1 }, { lesson: { ...shared, id: 'two' }, savedAt: 1 }]
    expect(isBackingAudioReferenced(lessons, 'shared')).toBe(true)
    expect(isBackingAudioReferenced([], 'shared')).toBe(false)
  })
})
