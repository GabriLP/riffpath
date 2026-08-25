import { describe, expect, it } from 'vitest'
import { starterLesson } from './lesson'
import { attachArticulationToAttempts, buildSessionReport, median, performanceAccuracy } from './sessionAnalytics'
import { idealArticulationEvent } from './articulation'

describe('session analytics', () => {
  it('recommends advancing after an accurate session', () => {
    const attempts = starterLesson.notes.map((note) => ({ noteId: note.id, expectedMidi: note.midi, playedMidi: note.midi, deltaMs: 40, correctPitch: true }))
    const report = buildSessionReport(starterLesson, attempts, starterLesson.notes.length, 80)
    expect(report.recommendation).toBe('advance')
    expect(report.recommendedSpeed).toBe(85)
  })

  it('slows down an inaccurate session', () => {
    const report = buildSessionReport(starterLesson, [], 2, 80)
    expect(report.recommendation).toBe('slow-down')
    expect(report.recommendedSpeed).toBe(70)
    expect(report.teacherAssessment?.primary?.code).toBe('missed-note')
  })

  it('reports extra attacks separately from wrong target pitches', () => {
    const note = starterLesson.notes[0]
    const report = buildSessionReport(starterLesson, [
      { noteId: note.id, expectedMidi: note.midi, playedMidi: note.midi + 5, deltaMs: 0, correctPitch: false },
      { noteId: null, expectedMidi: null, playedMidi: 48, deltaMs: null, correctPitch: false, kind: 'extra' },
    ], 0, 80)
    expect(report.wrongPitch).toBe(1)
    expect(report.extraAttacks).toBe(1)
  })

  it('reduces accuracy when correct notes are surrounded by wrong or extra attacks', () => {
    const clean = starterLesson.notes.map((note) => ({ noteId: note.id, expectedMidi: note.midi, playedMidi: note.midi, deltaMs: 0, correctPitch: true }))
    const noisy = [...clean,
      { noteId: null, expectedMidi: null, playedMidi: 48, deltaMs: null, correctPitch: false, kind: 'extra' as const },
      { noteId: starterLesson.notes[0].id, expectedMidi: starterLesson.notes[0].midi, playedMidi: 41, deltaMs: 0, correctPitch: false },
    ]
    expect(performanceAccuracy(starterLesson.notes.length, starterLesson.notes.length, clean)).toBe(100)
    expect(performanceAccuracy(starterLesson.notes.length, starterLesson.notes.length, noisy)).toBeLessThan(100)
  })

  it('uses the active mission criteria for progression', () => {
    const hitCount = Math.ceil(starterLesson.notes.length * .65)
    const attempts = starterLesson.notes.slice(0, hitCount).map((note) => ({ noteId: note.id, expectedMidi: note.midi, playedMidi: note.midi, deltaMs: 150, correctPitch: true }))
    const report = buildSessionReport(starterLesson, attempts, hitCount, 80, { targetAccuracy: 65, targetTimingMs: 220 })
    expect(report.recommendation).toBe('advance')
  })

  it('associates a released note with its closest scored onset', () => {
    const attempts = [{ noteId: 'a', expectedMidi: 40, playedMidi: 40, deltaMs: 20, correctPitch: true, capturedAtPerformanceMs: 1_000 }]
    const event = idealArticulationEvent(undefined, 40, 1_018)
    expect(attachArticulationToAttempts(attempts, event)[0].articulation?.id).toBe(event.id)
  })

  it('requires the requested articulation before advancing', () => {
    const target = { mode: 'muted' as const, label: 'palm muting corto', targetAccuracy: 70, maxDurationMs: 330, maxSustainRatio: .42 }
    const attempts = starterLesson.notes.map((note, index) => ({
      noteId: note.id, expectedMidi: note.midi, playedMidi: note.midi, deltaMs: 40, correctPitch: true,
      capturedAtPerformanceMs: index * 500,
      articulation: idealArticulationEvent(target, note.midi, index * 500),
    }))
    const report = buildSessionReport(starterLesson, attempts, starterLesson.notes.length, 80, { targetAccuracy: 80, targetTimingMs: 160, articulationTarget: target })
    expect(report.recommendation).toBe('advance')
    expect(report.articulationAccuracy).toBe(100)

    const ringing = attempts.map((attempt) => ({ ...attempt, articulation: idealArticulationEvent({ mode: 'sustain', label: 'aperto', targetAccuracy: 60, minDurationMs: 200, minSustainRatio: .4 }, attempt.playedMidi, attempt.capturedAtPerformanceMs) }))
    expect(buildSessionReport(starterLesson, ringing, starterLesson.notes.length, 80, { targetAccuracy: 80, targetTimingMs: 160, articulationTarget: target }).recommendation).toBe('repeat')
  })

  it('calculates a stable median offset', () => {
    expect(median([95, 100, 500, 105])).toBe(103)
  })
})
