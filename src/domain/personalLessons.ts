import type { Lesson } from './lesson'

export type PersonalLesson = {
  lesson: Lesson
  savedAt: number
}

const STORAGE_KEY = 'riffpath-personal-lessons-v1'

type StorageReader = Pick<Storage, 'getItem'>
type StorageWriter = Pick<Storage, 'getItem' | 'setItem'>

export function readPersonalLessons(storage: StorageReader): PersonalLesson[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isPersonalLesson).slice(0, 30)
  } catch {
    return []
  }
}

export function savePersonalLesson(storage: StorageWriter, lesson: Lesson, savedAt = Date.now()) {
  return savePersonalLessons(storage, [lesson], savedAt)
}

export function savePersonalLessons(storage: StorageWriter, lessons: Lesson[], savedAt = Date.now()) {
  const previous = readPersonalLessons(storage)
  const ids = new Set(lessons.map((lesson) => lesson.id))
  const next = [...lessons.map((lesson) => ({ lesson, savedAt })), ...previous.filter((item) => !ids.has(item.lesson.id))].slice(0, 30)
  storage.setItem(STORAGE_KEY, JSON.stringify(next))
  return next
}

export function deletePersonalLesson(storage: StorageWriter, lessonId: string) {
  const next = readPersonalLessons(storage).filter((item) => item.lesson.id !== lessonId)
  storage.setItem(STORAGE_KEY, JSON.stringify(next))
  return next
}

export function isBackingAudioReferenced(lessons: PersonalLesson[], audioId: string) {
  return lessons.some((item) => item.lesson.backingTrack?.audioId === audioId)
}

export function isPersonalLesson(value: unknown): value is PersonalLesson {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<PersonalLesson>
  const lesson = candidate.lesson as Partial<Lesson> | undefined
  return Number.isFinite(candidate.savedAt)
    && !!lesson
    && typeof lesson.id === 'string'
    && typeof lesson.title === 'string'
    && Number.isFinite(lesson.bpm)
    && Array.isArray(lesson.notes)
    && lesson.notes.length > 0
    && lesson.notes.length <= 512
    && lesson.notes.every((note) => !!note
      && typeof note.id === 'string'
      && typeof note.name === 'string'
      && Number.isFinite(note.midi)
      && Number.isFinite(note.string)
      && Number.isFinite(note.fret)
      && Number.isFinite(note.beat)
      && Number.isFinite(note.duration))
}
