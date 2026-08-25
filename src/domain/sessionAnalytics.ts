import type { Lesson } from './lesson'
import { evaluateArticulation, type ArticulationEvent, type ArticulationTarget } from './articulation'
import { buildTeacherAssessment, type TeacherAssessment } from './learningTutor'
import type { ChordRole } from './lesson'

export type NoteAttempt = {
  noteId: string | null
  expectedMidi: number | null
  playedMidi: number
  playedMidis?: number[]
  missingRoles?: ChordRole[]
  kind?: 'target' | 'extra'
  deltaMs: number | null
  /** Timing after hardware-path correction, used by the score. */
  rawDeltaMs?: number | null
  /** Input + output latency removed from rawDeltaMs; never player reaction time. */
  hardwareOffsetMs?: number
  correctPitch: boolean
  capturedAtPerformanceMs?: number
  articulation?: ArticulationEvent
}

export type SessionReportData = {
  lessonId: string
  lessonTitle: string
  completedAt: string
  accuracy: number
  timingAverageMs: number
  perfect: number
  early: number
  late: number
  wrongPitch: number
  extraAttacks?: number
  articulationMeasured: number
  articulationAccuracy: number | null
  durationAverageMs: number | null
  decayAverageDb: number | null
  attackVariationPercent: number | null
  articulationLabel: string | null
  weakNoteIds: string[]
  recommendation: 'advance' | 'repeat' | 'slow-down'
  recommendedSpeed: number
  headline: string
  adaptationKind?: 'weak-spot'
  teacherAssessment?: TeacherAssessment
}

export type SessionCriteria = {
  targetAccuracy: number
  targetTimingMs: number
  articulationTarget?: ArticulationTarget
}

export function buildSessionReport(
  lesson: Lesson,
  attempts: NoteAttempt[],
  hitCount: number,
  speed: number,
  criteria: SessionCriteria = { targetAccuracy: 85, targetTimingMs: 130 },
  priorReports: SessionReportData[] = [],
): SessionReportData {
  const accuracy = performanceAccuracy(lesson.notes.length, hitCount, attempts)
  const timed = attempts.filter((attempt): attempt is NoteAttempt & { deltaMs: number } => attempt.correctPitch && attempt.deltaMs !== null)
  const timingAverageMs = timed.length ? Math.round(average(timed.map((attempt) => Math.abs(attempt.deltaMs)))) : 0
  const perfect = timed.filter((attempt) => Math.abs(attempt.deltaMs) <= 100).length
  const early = timed.filter((attempt) => attempt.deltaMs < -100).length
  const late = timed.filter((attempt) => attempt.deltaMs > 100).length
  const wrongPitch = attempts.filter((attempt) => attempt.kind !== 'extra' && !attempt.correctPitch).length
  const extraAttacks = attempts.filter((attempt) => attempt.kind === 'extra').length
  const articulations = attempts.flatMap((attempt) => attempt.articulation ? [attempt.articulation] : [])
  const articulationAccuracy = criteria.articulationTarget && articulations.length
    ? Math.round(articulations.filter((event) => evaluateArticulation(event, criteria.articulationTarget!)).length / articulations.length * 100)
    : null
  const durationAverageMs = articulations.length ? Math.round(average(articulations.map((event) => event.durationMs))) : null
  const decayAverageDb = articulations.length ? Math.round(average(articulations.map((event) => event.decayDb)) * 10) / 10 : null
  const attackVariationPercent = articulations.length ? Math.round(coefficientOfVariation(articulations.map((event) => event.peakLevel))) : null
  const weakNoteIds = lesson.notes
    .filter((note) => !attempts.some((attempt) => attempt.noteId === note.id
      && attempt.correctPitch
      && (attempt.deltaMs === null || Math.abs(attempt.deltaMs) <= 240)
      && (!criteria.articulationTarget || (attempt.articulation && evaluateArticulation(attempt.articulation, criteria.articulationTarget)))))
    .map((note) => note.sourceNoteId ?? note.id)

  const articulationSatisfied = !criteria.articulationTarget
    || (articulationAccuracy !== null && articulationAccuracy >= criteria.articulationTarget.targetAccuracy)
  const pitchAndTimingSatisfied = accuracy >= criteria.targetAccuracy && timingAverageMs <= criteria.targetTimingMs
  const recommendation = pitchAndTimingSatisfied && articulationSatisfied
    ? 'advance'
    : accuracy >= Math.max(50, criteria.targetAccuracy - 15) ? 'repeat' : 'slow-down'
  const recommendedSpeed = recommendation === 'advance'
    ? Math.min(110, speed + 5)
    : recommendation === 'slow-down' ? Math.max(50, speed - 10) : speed
  const headline = recommendation === 'advance'
    ? 'Fondamenta solide. Puoi alzare l’asticella.'
    : pitchAndTimingSatisfied && !articulationSatisfied
      ? 'Il tempo c’è. Ora controlliamo la durata del suono.'
      : recommendation === 'repeat'
        ? 'Ci sei quasi. Consolida i punti deboli.'
        : 'Riduciamo il tempo e rendiamo pulito ogni gesto.'
  const teacherAssessment = buildTeacherAssessment({
    lesson, attempts, speed, targetAccuracy: criteria.targetAccuracy, targetTimingMs: criteria.targetTimingMs,
    articulationTarget: criteria.articulationTarget, priorReports,
  })

  return {
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    completedAt: new Date().toISOString(),
    accuracy,
    timingAverageMs,
    perfect,
    early,
    late,
    wrongPitch,
    extraAttacks,
    articulationMeasured: articulations.length,
    articulationAccuracy,
    durationAverageMs,
    decayAverageDb,
    attackVariationPercent,
    articulationLabel: criteria.articulationTarget?.label ?? null,
    weakNoteIds,
    recommendation,
    recommendedSpeed,
    headline,
    teacherAssessment,
  }
}

/** Harmonic mean of target recall and clean-attack precision. */
export function performanceAccuracy(targetCount: number, hitCount: number, attempts: NoteAttempt[]) {
  const hits = Math.max(0, Math.min(targetCount, hitCount))
  const errors = attempts.filter((attempt) => attempt.kind === 'extra' || !attempt.correctPitch).length
  const precision = hits / Math.max(1, hits + errors)
  const recall = hits / Math.max(1, targetCount)
  return precision + recall ? Math.round((2 * precision * recall) / (precision + recall) * 100) : 0
}

export function attachArticulationToAttempts(attempts: NoteAttempt[], event: ArticulationEvent, toleranceMs = 140) {
  let matchIndex = -1
  let closest = Number.POSITIVE_INFINITY
  attempts.forEach((attempt, index) => {
    if (attempt.kind === 'extra' || !attempt.correctPitch || attempt.playedMidi !== event.midi || attempt.articulation || attempt.capturedAtPerformanceMs === undefined) return
    const distance = Math.abs(attempt.capturedAtPerformanceMs - event.startedAtPerformanceMs)
    if (distance <= toleranceMs && distance < closest) {
      closest = distance
      matchIndex = index
    }
  })
  if (matchIndex < 0) return attempts
  return attempts.map((attempt, index) => index === matchIndex ? { ...attempt, articulation: event } : attempt)
}

export function median(values: number[]) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

function coefficientOfVariation(values: number[]) {
  const mean = average(values)
  if (!values.length || mean <= 0) return 0
  const variance = average(values.map((value) => (value - mean) ** 2))
  return Math.sqrt(variance) / mean * 100
}
