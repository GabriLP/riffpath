import { describe, expect, it } from 'vitest'
import { curriculum } from './curriculum'
import { buildWeakSpotDrill, finalizeRemediationReport, isFullCurriculumAttempt, remediationDurationBeats } from './remediation'
import { buildSessionReport } from './sessionAnalytics'

describe('weak-spot remediation', () => {
  it('returns null when the report no longer points to a source note', () => {
    expect(buildWeakSpotDrill(curriculum[0].lesson, curriculum[0].id, ['missing'])).toBeNull()
  })

  it('adds musical context and repeats a compact phrase three times', () => {
    const source = curriculum[1].lesson
    const drill = buildWeakSpotDrill(source, curriculum[1].id, [source.notes[3].id])!
    expect(drill.weakCount).toBe(1)
    expect(drill.lesson.adaptation).toMatchObject({ sourceUnitId: curriculum[1].id, repeats: 3 })
    expect(drill.lesson.notes.length).toBeGreaterThanOrEqual(9)
    expect(new Set(drill.lesson.notes.map((note) => note.sourceNoteId))).toContain(source.notes[3].id)
    expect(remediationDurationBeats(drill)).toBeGreaterThan(drill.lesson.adaptation!.phraseBeats * 2)
    expect(remediationDurationBeats(drill)).toBeLessThanOrEqual(drill.lesson.adaptation!.phraseBeats * 3)
  })

  it('preserves complete chord requirements and positions', () => {
    const source = curriculum.find((unit) => unit.id === 'power-chord-roots')!
    const drill = buildWeakSpotDrill(source.lesson, source.id, [source.lesson.notes[2].id])!
    const target = drill.lesson.notes.find((note) => note.sourceNoteId === source.lesson.notes[2].id)!
    expect(target.requiredMidis).toEqual(source.lesson.notes[2].requiredMidis)
    expect(target.chordPositions).toEqual(source.lesson.notes[2].chordPositions)
  })

  it('reports repeated misses using their original source note id', () => {
    const source = curriculum[0]
    const drill = buildWeakSpotDrill(source.lesson, source.id, [source.lesson.notes[2].id])!
    const report = buildSessionReport(drill.lesson, [], 0, 60)
    expect(new Set(report.weakNoteIds)).toContain(source.lesson.notes[2].id)
    expect(report.weakNoteIds.some((id) => id.startsWith('repair-'))).toBe(false)
  })

  it('associates drill evidence with the source skill without granting full-attempt status', () => {
    const source = curriculum[0]
    const drill = buildWeakSpotDrill(source.lesson, source.id, [source.lesson.notes[2].id])!
    const base = buildSessionReport(drill.lesson, [], drill.lesson.notes.length, 60)
    const report = finalizeRemediationReport(drill.lesson, source.lesson.id, base)
    expect(report.lessonId).toBe(source.lesson.id)
    expect(report.adaptationKind).toBe('weak-spot')
    expect(isFullCurriculumAttempt(drill.lesson)).toBe(false)
    expect(isFullCurriculumAttempt(source.lesson)).toBe(true)
  })
})
