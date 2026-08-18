import { describe, expect, it } from 'vitest'
import { starterLesson, type Lesson } from './lesson'
import { buildTeacherAssessment, type TutorAttempt } from './learningTutor'

const assessment = (attempts: TutorAttempt[], lesson: Lesson = starterLesson, priorReports: Parameters<typeof buildTeacherAssessment>[0]['priorReports'] = []) => buildTeacherAssessment({
  lesson, attempts, speed: 80, targetAccuracy: 85, targetTimingMs: 130, priorReports,
})

describe('learning tutor', () => {
  it('prioritizes a nearby pitch and explains the inference cautiously', () => {
    const target = starterLesson.notes[1]
    const attempts: TutorAttempt[] = starterLesson.notes.map((note) => ({ noteId: note.id, expectedMidi: note.midi, playedMidi: note.midi, deltaMs: 20, correctPitch: true }))
    attempts[1] = { noteId: target.id, expectedMidi: target.midi, playedMidi: target.midi + 1, deltaMs: 20, correctPitch: false }
    const result = assessment(attempts)
    expect(result.primary?.code).toBe('nearby-pitch')
    expect(result.primary?.likelyCause).toContain('non si può confermare')
    expect(result.prescription.loop).toBeDefined()
    expect(result.prescription.speed).toBe(70)
  })

  it('separates extra attacks from pitch errors and prescribes muting', () => {
    const attempts: TutorAttempt[] = starterLesson.notes.map((note) => ({ noteId: note.id, expectedMidi: note.midi, playedMidi: note.midi, deltaMs: 20, correctPitch: true }))
    attempts.push({ noteId: null, expectedMidi: null, playedMidi: 47, deltaMs: null, correctPitch: false, kind: 'extra' })
    const result = assessment(attempts)
    expect(result.primary?.code).toBe('extra-attack')
    expect(result.primary?.instruction).toContain('silenziare')
  })

  it('detects a systematic late pattern instead of generic poor timing', () => {
    const attempts = starterLesson.notes.map((note) => ({ noteId: note.id, expectedMidi: note.midi, playedMidi: note.midi, deltaMs: 190, correctPitch: true }))
    const result = assessment(attempts)
    expect(result.diagnostics.some((diagnostic) => diagnostic.code === 'consistently-late')).toBe(true)
    expect(result.prescription.mode).toBe('slow')
  })

  it('identifies an incomplete chord and its missing role', () => {
    const chordLesson: Lesson = { ...starterLesson, notes: [{ ...starterLesson.notes[0], requiredMidis: [40, 47], chordName: 'E5' }] }
    const result = assessment([{ noteId: 'n0', expectedMidi: 40, playedMidi: 40, playedMidis: [40], missingRoles: ['fifth'], deltaMs: 0, correctPitch: false }], chordLesson)
    expect(result.primary?.code).toBe('incomplete-chord')
    expect(result.primary?.instruction).toContain("Forma l'accordo")
  })

  it('recognizes a repeated weakness from prior sessions', () => {
    const target = starterLesson.notes[0]
    const attempts = [{ noteId: target.id, expectedMidi: target.midi, playedMidi: target.midi + 1, deltaMs: 0, correctPitch: false }]
    const first = assessment(attempts)
    const repeated = assessment(attempts, starterLesson, [{ lessonId: starterLesson.id, accuracy: 20, timingAverageMs: 0, teacherAssessment: first }])
    expect(repeated.repeatedPattern).toBe(true)
    expect(repeated.message).toContain('si ripete')
  })
})
