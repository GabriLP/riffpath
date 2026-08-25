import { describe, expect, it } from 'vitest'
import { coachNextAction, evaluatePassport, repertoireManifests, updateSpeedLadder, type PassportAttempt, type SpeedLadderState } from './repertoirePassport'

const take = (scope: PassportAttempt['scope'], extra: Partial<PassportAttempt> = {}): PassportAttempt => ({ id: crypto.randomUUID(), songId: repertoireManifests[0].songId, scope, tempoPercent: 100, accuracy: .95, timingMs: 90, articulation: .9, memoryMode: scope === 'performance', completeTake: true, passed: true, at: Date.now(), ...extra })

describe('Repertoire Passport', () => {
  it('contains thirty curated manifests with accessible milestones and lessons', () => {
    expect(repertoireManifests).toHaveLength(30)
    for (const manifest of repertoireManifests) { expect(manifest.contentStatus).toBe('curated'); expect(manifest.milestones[0]).toBe('riff'); expect(manifest.sections.every((section) => section.lessonId)).toBe(true) }
  })

  it('never grants a full-song badge from riff takes', () => {
    const manifest = repertoireManifests[0]
    expect(evaluatePassport(manifest, [take('riff'), take('riff')]).achieved).toEqual(['riff'])
  })

  it('moves the speed ladder after two consecutive results', () => {
    let state: SpeedLadderState = { step: 60, consecutivePasses: 0, consecutiveFailures: 0 }
    state = updateSpeedLadder(state, true); expect(state.step).toBe(60)
    state = updateSpeedLadder(state, true); expect(state.step).toBe(70)
    state = updateSpeedLadder(state, false); state = updateSpeedLadder(state, false); expect(state.step).toBe(60)
  })

  it('explains a weak-bar loop with three repetitions', () => {
    const action = coachNextAction(repertoireManifests[0], [take('section', { weakBars: [{ bar: 12, accuracy: .61, timingMs: 220, startBeat: 44, endBeat: 48 }] })])
    expect(action).toMatchObject({ kind: 'weak-bar-loop', loop: { repetitions: 3, startBeat: 44, endBeat: 48 } })
  })
})
