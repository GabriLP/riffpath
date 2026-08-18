import { totalBeats, type Lesson, type LessonNote } from './lesson'
import type { SessionReportData } from './sessionAnalytics'

export type WeakSpotDrill = {
  lesson: Lesson
  weakCount: number
  sourceNoteIds: string[]
  summary: string
}

const MAX_PHRASE_NOTES = 6
const REPEATS = 3

export function buildWeakSpotDrill(source: Lesson, sourceUnitId: string, weakNoteIds: readonly string[]): WeakSpotDrill | null {
  const weakSet = new Set(weakNoteIds)
  const weakIndexes = source.notes.flatMap((note, index) => weakSet.has(note.sourceNoteId ?? note.id) ? [index] : [])
  if (!weakIndexes.length) return null

  const selected = selectContextIndexes(weakIndexes, source.notes.length)
  const phrase = compactPhrase(selected.map((index) => source.notes[index]))
  const phraseBeats = roundUpMeasure(Math.max(...phrase.map((note) => note.beat + note.duration)))
  const notes = Array.from({ length: REPEATS }, (_, repeat) => phrase.map((note) => ({
    ...note,
    id: `repair-${repeat}-${note.id}`,
    sourceNoteId: note.sourceNoteId ?? note.id,
    beat: note.beat + repeat * phraseBeats,
  }))).flat()
  const sourceNoteIds = [...new Set(phrase.map((note) => note.sourceNoteId ?? note.id))]
  const weakCount = [...new Set(weakIndexes.map((index) => source.notes[index].sourceNoteId ?? source.notes[index].id))].length

  return {
    lesson: {
      id: `repair-${source.id}`,
      title: `Micro-riff · ${source.title}`,
      subtitle: `${weakCount} punt${weakCount === 1 ? 'o' : 'i'} debole${weakCount === 1 ? '' : 'i'} · frase ripetuta ${REPEATS} volte`,
      bpm: source.bpm,
      tuning: [...source.tuning],
      focus: 'Isola il gesto, riconosci il contesto e ricostruisci la precisione prima della missione completa.',
      notes,
      adaptation: {
        kind: 'weak-spot',
        sourceUnitId,
        sourceLessonId: source.id,
        weakNoteIds: [...new Set(weakNoteIds)],
        phraseBeats,
        repeats: REPEATS,
      },
    },
    weakCount,
    sourceNoteIds,
    summary: phrase.map(noteLabel).join(' · '),
  }
}

function selectContextIndexes(weakIndexes: number[], noteCount: number) {
  const selected: number[] = []
  const add = (index: number) => {
    if (index >= 0 && index < noteCount && !selected.includes(index) && selected.length < MAX_PHRASE_NOTES) selected.push(index)
  }
  weakIndexes.forEach(add)
  for (const distance of [1, 2]) {
    weakIndexes.forEach((index) => add(index - distance))
    weakIndexes.forEach((index) => add(index + distance))
  }
  return selected.sort((left, right) => left - right)
}

function compactPhrase(notes: LessonNote[]) {
  const ordered = [...notes].sort((left, right) => left.beat - right.beat)
  let beat = 0
  return ordered.map((note, index) => {
    if (index > 0) {
      const sourceGap = note.beat - ordered[index - 1].beat
      beat += Math.max(.5, Math.min(2, sourceGap))
    }
    return { ...note, beat, duration: Math.max(.25, Math.min(2, note.duration)) }
  })
}

function roundUpMeasure(beats: number) {
  return Math.max(4, Math.ceil(beats / 4) * 4)
}

function noteLabel(note: LessonNote) {
  return note.chordName ?? `${note.name} · C${note.string}/T${note.fret}`
}

export function remediationDurationBeats(drill: WeakSpotDrill) {
  return totalBeats(drill.lesson)
}

export function finalizeRemediationReport(lesson: Lesson, sourceLessonId: string, report: SessionReportData): SessionReportData {
  if (!lesson.adaptation) return report
  return {
    ...report,
    lessonId: sourceLessonId,
    adaptationKind: 'weak-spot',
    headline: report.recommendation === 'advance'
      ? 'Punto debole riparato. Ora ricostruiamo la missione intera.'
      : report.headline,
  }
}

export function isFullCurriculumAttempt(lesson: Lesson) {
  return !lesson.adaptation
}
