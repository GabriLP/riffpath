import type { PersonalLesson } from './personalLessons'
import type { SessionReportData } from './sessionAnalytics'
import type { Lesson } from './lesson'

export type SongPracticeSettings = { speed: number; loopStart: number; loopEnd: number; loopEnabled: boolean; updatedAt: number }
export type SongProject = {
  id: string
  title: string
  sourceName: string
  sections: PersonalLesson[]
  fullLesson: Lesson
  attemptedSections: number
  averageAccuracy: number | null
  recommendedLessonId: string
}
export type PersonalCoachCue = { title: string; tip: string; target: string; suggestedLoop: { start: number; end: number } | null }

const STORAGE_KEY = 'riffpath-song-practice-v1'
const defaults = (): SongPracticeSettings => ({ speed: 80, loopStart: 0, loopEnd: 4, loopEnabled: false, updatedAt: 0 })

export function readSongPractice(storage: Pick<Storage, 'getItem'>, lessonId: string): SongPracticeSettings {
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>
    return isSettings(parsed[lessonId]) ? parsed[lessonId] : defaults()
  } catch { return defaults() }
}

export function saveSongPractice(storage: Pick<Storage, 'getItem' | 'setItem'>, lessonId: string, settings: Omit<SongPracticeSettings, 'updatedAt'>) {
  let previous: Record<string, unknown> = {}
  try { previous = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown> } catch { /* replace damaged data */ }
  const next = { ...previous, [lessonId]: { ...settings, speed: clamp(settings.speed, 50, 110), loopStart: Math.max(0, settings.loopStart), loopEnd: Math.max(settings.loopStart + .25, settings.loopEnd), updatedAt: Date.now() } }
  storage.setItem(STORAGE_KEY, JSON.stringify(next))
  return next[lessonId] as SongPracticeSettings
}

export function buildSongProjects(personalLessons: PersonalLesson[], reports: SessionReportData[]): SongProject[] {
  const grouped = new Map<string, PersonalLesson[]>()
  personalLessons.forEach((item) => {
    const audioId = item.lesson.backingTrack?.audioId
    if (!audioId) return
    grouped.set(audioId, [...(grouped.get(audioId) ?? []), item])
  })
  return [...grouped.entries()].map(([id, entries]) => {
    const sections = [...entries].sort((a, b) => (a.lesson.sourceSection?.startSeconds ?? 0) - (b.lesson.sourceSection?.startSeconds ?? 0))
    const latest = new Map<string, SessionReportData>()
    reports.forEach((report) => { if (sections.some((item) => item.lesson.id === report.lessonId)) latest.set(report.lessonId, report) })
    const attempted = sections.filter((item) => latest.has(item.lesson.id))
    const accuracy = attempted.length ? Math.round(attempted.reduce((sum, item) => sum + latest.get(item.lesson.id)!.accuracy, 0) / attempted.length) : null
    const recommended = sections.find((item) => !latest.has(item.lesson.id)) ?? [...sections].sort((a, b) => (latest.get(a.lesson.id)?.accuracy ?? 101) - (latest.get(b.lesson.id)?.accuracy ?? 101))[0]
    const first = sections[0].lesson
    return { id, title: projectTitle(first.title), sourceName: first.backingTrack?.sourceName ?? 'Audio locale', sections, fullLesson: buildFullSongLesson(id, sections), attemptedSections: attempted.length, averageAccuracy: accuracy, recommendedLessonId: recommended.lesson.id }
  }).sort((a, b) => Math.max(...b.sections.map((item) => item.savedAt)) - Math.max(...a.sections.map((item) => item.savedAt)))
}

export function buildFullSongLesson(projectId: string, sections: PersonalLesson[]): Lesson {
  const ordered = [...sections].sort((left, right) => (left.lesson.sourceSection?.startSeconds ?? 0) - (right.lesson.sourceSection?.startSeconds ?? 0))
  const first = ordered[0]?.lesson
  if (!first) throw new Error('Un progetto senza sezioni non può diventare un brano completo.')
  const bpm = first.bpm
  // A full-song lesson always starts at the beginning of the source audio.
  // Sections may have been created from an intro/riff that starts later; using
  // the first section as the transport origin silently skipped that lead-in.
  const startSeconds = 0
  const endSeconds = Math.max(
    first.backingTrack?.durationSeconds ?? 0,
    ...ordered.map((item) => item.lesson.sourceSection?.endSeconds ?? item.lesson.backingTrack?.endTimeSeconds ?? startSeconds),
  )
  const notes = ordered.flatMap((item, sectionIndex) => {
    const sectionStart = item.lesson.sourceSection?.startSeconds ?? item.lesson.backingTrack?.startTimeSeconds ?? startSeconds
    const offsetBeats = (sectionStart - startSeconds) * bpm / 60
    return item.lesson.notes.map((note) => ({
      ...note,
      id: `full-${sectionIndex}-${note.id}`,
      sourceNoteId: note.sourceNoteId ?? note.id,
      beat: note.beat + offsetBeats,
    }))
  }).sort((left, right) => left.beat - right.beat)
  return {
    ...first,
    id: `${projectId}-full-song`,
    title: projectTitle(first.title),
    subtitle: `Brano completo Â· ${ordered.length} sezioni sincronizzate`,
    focus: 'Suona l’intero brano senza blocchi didattici: usa il loop solo quando vuoi isolare un passaggio.',
    notes,
    sourceSection: undefined,
    backingTrack: first.backingTrack ? { ...first.backingTrack, startTimeSeconds: startSeconds, endTimeSeconds: endSeconds } : undefined,
  }
}

export function nextSongSection(projects: SongProject[], lessonId: string) {
  const project = projects.find((item) => item.sections.some((section) => section.lesson.id === lessonId))
  if (!project) return null
  const index = project.sections.findIndex((section) => section.lesson.id === lessonId)
  return project.sections[index + 1]?.lesson ?? null
}

export function personalCoachCue(lesson: Lesson, reports: SessionReportData[]): PersonalCoachCue {
  const report = [...reports].reverse().find((item) => item.lessonId === lesson.id)
  if (!report) return { title: 'Prima passata: ascolta e mappa il riff', tip: 'Ascolta una volta il brano al 100%. Se il passaggio è troppo rapido, scendi poi all’80% e lascia che il primo tentativo misuri i punti difficili.', target: 'completa una passata senza fermarti', suggestedLoop: null }
  const weak = lesson.notes.filter((note) => report.weakNoteIds.includes(note.sourceNoteId ?? note.id))
  const loop = weak.length ? { start: Math.max(0, Math.floor(Math.min(...weak.map((note) => note.beat)) / 4) * 4), end: Math.min(Math.max(...lesson.notes.map((note) => note.beat + note.duration)), Math.ceil((Math.max(...weak.map((note) => note.beat + note.duration)) + .01) / 4) * 4) } : null
  if (report.accuracy < 70) return { title: 'Rendi affidabili le posizioni', tip: 'Il coach ha isolato gli eventi mancati: controlla corda e tasto senza inseguire la velocità originale.', target: `precisione almeno 75% · ${report.recommendedSpeed}%`, suggestedLoop: loop }
  if (report.timingAverageMs > 180) return { title: 'Aggancia il riff alla pulsazione', tip: 'Le note ci sono: usa il loop breve e fai coincidere ogni attacco con metronomo e backing.', target: `timing medio sotto 180 ms · ${report.recommendedSpeed}%`, suggestedLoop: loop }
  return { title: 'Consolida e avvicinati al tempo reale', tip: 'Tre esecuzioni coerenti valgono più di un singolo tentativo veloce. Alza il tempo a passi del 5%.', target: 'tre passate coerenti · timing sotto 150 ms', suggestedLoop: loop }
}

function projectTitle(title: string) { return title.split(' · ')[0].trim() || title }
function clamp(value: number, min: number, max: number) { return Math.min(max, Math.max(min, value)) }
function isSettings(value: unknown): value is SongPracticeSettings {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<SongPracticeSettings>
  return Number.isFinite(item.speed) && Number.isFinite(item.loopStart) && Number.isFinite(item.loopEnd) && typeof item.loopEnabled === 'boolean' && Number.isFinite(item.updatedAt)
}
