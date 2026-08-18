import type { BackingAudioInfo } from '../audio/backingAudioStore'
import type { PersonalLesson } from './personalLessons'

export type AudioProjectInventory = BackingAudioInfo & {
  lessons: Array<{ id: string; title: string; sectionName: string | null }>
  orphan: boolean
}

export type StorageInventory = {
  projects: AudioProjectInventory[]
  orphanIds: string[]
  missingAudioIds: string[]
  totalAudioBytes: number
  reclaimableBytes: number
}

export function buildStorageInventory(audioFiles: BackingAudioInfo[], personalLessons: PersonalLesson[]): StorageInventory {
  const references = new Map<string, AudioProjectInventory['lessons']>()
  personalLessons.forEach(({ lesson }) => {
    const audioId = lesson.backingTrack?.audioId
    if (!audioId) return
    const previous = references.get(audioId) ?? []
    previous.push({ id: lesson.id, title: lesson.title, sectionName: lesson.sourceSection?.name ?? null })
    references.set(audioId, previous)
  })
  const availableIds = new Set(audioFiles.map((file) => file.id))
  const projects = audioFiles.map((file) => {
    const lessons = references.get(file.id) ?? []
    return { ...file, lessons, orphan: lessons.length === 0 }
  })
  const orphanProjects = projects.filter((project) => project.orphan)
  return {
    projects,
    orphanIds: orphanProjects.map((project) => project.id),
    missingAudioIds: [...references.keys()].filter((id) => !availableIds.has(id)),
    totalAudioBytes: projects.reduce((sum, project) => sum + project.sizeBytes, 0),
    reclaimableBytes: orphanProjects.reduce((sum, project) => sum + project.sizeBytes, 0),
  }
}
