import { describe, expect, it } from 'vitest'
import { buildCoachPlan } from './coachEngine'
import { curriculum } from './curriculum'
import type { SessionReportData } from './sessionAnalytics'

const report = (overrides: Partial<SessionReportData> = {}): SessionReportData => ({
  lessonId: curriculum[0].lesson.id,
  lessonTitle: curriculum[0].title,
  completedAt: '2026-08-09T10:00:00.000Z',
  accuracy: 60,
  timingAverageMs: 180,
  perfect: 3,
  early: 1,
  late: 1,
  wrongPitch: 2,
  articulationMeasured: 4,
  articulationAccuracy: 70,
  durationAverageMs: 260,
  decayAverageDb: -8,
  attackVariationPercent: 12,
  articulationLabel: null,
  weakNoteIds: [],
  recommendation: 'repeat',
  recommendedSpeed: 70,
  headline: 'Test',
  ...overrides,
})

describe('adaptive coach engine', () => {
  it('introduces the first unlocked skill to a new player', () => {
    const plan = buildCoachPlan(new Set(), [], '2026-08-10')
    expect(plan.lessonId).toBe(curriculum[0].lesson.id)
    expect(plan.decision.kind).toBe('learn')
    expect(plan.skillEvidence.confidence).toBe('new')
  })

  it('repairs pitch accuracy before advancing', () => {
    const weakId = curriculum[0].lesson.notes[2].id
    const plan = buildCoachPlan(new Set(), [report({ accuracy: 42, timingAverageMs: 90, recommendation: 'slow-down', recommendedSpeed: 60, weakNoteIds: [weakId] })], '2026-08-10')
    expect(plan.decision.kind).toBe('repair-accuracy')
    expect(plan.targetSpeed).toBeLessThanOrEqual(60)
    expect(plan.blocks[0].detail).toContain('una nota pulita')
    expect(plan.drill?.lesson.adaptation?.weakNoteIds).toContain(weakId)
    expect(plan.blocks[1].title).toContain('Micro-riff')
  })

  it('isolates timing when pitch accuracy is already sufficient', () => {
    const plan = buildCoachPlan(new Set(), [report({ accuracy: 78, timingAverageMs: 290 })], '2026-08-10')
    expect(plan.decision.kind).toBe('repair-timing')
    expect(plan.reason).toContain('fuori griglia')
  })

  it('uses articulation as a separate weakness', () => {
    const unit = curriculum[0]
    const plan = buildCoachPlan(new Set(), [report({ accuracy: unit.targetAccuracy + 5, timingAverageMs: unit.targetTimingMs - 20, articulationAccuracy: 30 })], '2026-08-10')
    expect(plan.decision.kind).toBe('repair-articulation')
  })

  it('does not let an unrelated latest report alter the active skill', () => {
    const completed = new Set([curriculum[0].id])
    const active = curriculum[1]
    const reports = [
      report({ lessonId: active.lesson.id, accuracy: 72, timingAverageMs: 190, recommendation: 'repeat', recommendedSpeed: 75 }),
      report({ lessonId: curriculum[0].lesson.id, completedAt: '2026-08-09T12:00:00.000Z', accuracy: 20, recommendation: 'slow-down', recommendedSpeed: 50 }),
    ]
    const plan = buildCoachPlan(completed, reports, '2026-08-10')
    expect(plan.lessonId).toBe(active.lesson.id)
    expect(plan.targetSpeed).toBeGreaterThanOrEqual(60)
  })

  it('schedules a spaced review for a mastered skill that is becoming stale', () => {
    const completed = new Set([curriculum[0].id])
    const oldMastery = report({ completedAt: '2026-07-30T10:00:00.000Z', accuracy: 90, timingAverageMs: 120, recommendation: 'advance' })
    const plan = buildCoachPlan(completed, [oldMastery], '2026-08-10')
    expect(plan.lessonId).toBe(curriculum[0].lesson.id)
    expect(plan.decision.kind).toBe('review')
    expect(plan.decision.evidence).toContain('10 giorni')
  })

  it('keeps advancing when completed skills are not due for review', () => {
    const completed = new Set([curriculum[0].id])
    const recentMastery = report({ accuracy: 90, timingAverageMs: 120, recommendation: 'advance' })
    const plan = buildCoachPlan(completed, [recentMastery], '2026-08-10')
    expect(plan.lessonId).toBe(curriculum[1].lesson.id)
    expect(plan.decision.kind).toBe('learn')
  })

  it('repairs a failed review before introducing another skill', () => {
    const completed = new Set([curriculum[0].id])
    const failedReview = report({ accuracy: 88, timingAverageMs: 310, recommendation: 'repeat', recommendedSpeed: 70 })
    const plan = buildCoachPlan(completed, [failedReview], '2026-08-10')
    expect(plan.lessonId).toBe(curriculum[0].lesson.id)
    expect(plan.decision.kind).toBe('repair-timing')
  })

  it('chooses the same song for the same date and learning state', () => {
    const first = buildCoachPlan(new Set(), [], '2026-08-10')
    const second = buildCoachPlan(new Set(), [], '2026-08-10')
    expect(first.song.id).toBe(second.song.id)
  })

  it('selects syncopation when the first eleven missions are complete', () => {
    const completed = new Set(curriculum.slice(0, 11).map((unit) => unit.id))
    const plan = buildCoachPlan(completed, [], '2026-08-10')
    expect(plan.lessonId).toBe('syncopated-power-groove')
    expect(plan.focus).toBe('syncopation')
    expect(plan.decision.kind).toBe('learn')
  })
})
