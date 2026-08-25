import { millisecondsFromBeats } from '../audio/practiceClock'
import { chordRequirements, isChordTarget } from './chord'
import type { LessonNote } from './lesson'

export type NoteMatch = {
  note: LessonNote
  deltaMs: number
  correctPitch: boolean
}

export function matchPlayedNote({
  notes,
  playedMidi,
  beat,
  bpm,
  speed,
  consumedIds,
  earlyWindowMs = 320,
  lateWindowMs = 440,
  pitchTimingSlackMs = 90,
  exactPitchWindowMs = 300,
}: {
  notes: LessonNote[]
  playedMidi: number
  beat: number
  bpm: number
  speed: number
  consumedIds: ReadonlySet<string>
  earlyWindowMs?: number
  lateWindowMs?: number
  pitchTimingSlackMs?: number
  exactPitchWindowMs?: number
}): NoteMatch | null {
  const candidates = notes
    .filter((note) => !consumedIds.has(note.id) && !isChordTarget(note))
    .map((note) => ({ note, deltaMs: millisecondsFromBeats(beat - note.beat, bpm, speed) }))
    .filter(({ deltaMs }) => deltaMs >= -earlyWindowMs && deltaMs <= lateWindowMs)

  if (!candidates.length) return null
  const nearest = nearestInTime(candidates)
  const matchingPitch = candidates.filter(({ note, deltaMs }) => note.midi === playedMidi
    && Math.abs(deltaMs) <= exactPitchWindowMs
    && Math.abs(deltaMs) <= Math.abs(nearest.deltaMs) + pitchTimingSlackMs)
  const selected = matchingPitch.length ? nearestInTime(matchingPitch) : nearest
  return { ...selected, correctPitch: selected.note.midi === playedMidi }
}

export function matchPlayedChord({
  notes,
  playedMidis,
  beat,
  bpm,
  speed,
  consumedIds,
  earlyWindowMs = 340,
  lateWindowMs = 460,
  pitchTimingSlackMs = 100,
  exactPitchWindowMs = 320,
}: {
  notes: LessonNote[]
  playedMidis: number[]
  beat: number
  bpm: number
  speed: number
  consumedIds: ReadonlySet<string>
  earlyWindowMs?: number
  lateWindowMs?: number
  pitchTimingSlackMs?: number
  exactPitchWindowMs?: number
}): (NoteMatch & { missingMidis: number[]; missingPitchClasses: number[] }) | null {
  const candidates = notes
    .filter((note) => !consumedIds.has(note.id) && isChordTarget(note))
    .map((note) => ({ note, deltaMs: millisecondsFromBeats(beat - note.beat, bpm, speed) }))
    .filter(({ deltaMs }) => deltaMs >= -earlyWindowMs && deltaMs <= lateWindowMs)
  if (!candidates.length) return null
  const evaluated = candidates.map((candidate) => {
    const missing = chordRequirements(candidate.note, playedMidis).filter((requirement) => !requirement.present)
    const missingMidis = missing.filter((requirement) => requirement.kind === 'midi').map((requirement) => requirement.value)
    const missingPitchClasses = missing.filter((requirement) => requirement.kind === 'pitch-class').map((requirement) => requirement.value)
    return { ...candidate, missingMidis, missingPitchClasses, correctPitch: missing.length === 0 }
  })
  const nearest = nearestInTime(evaluated)
  const complete = evaluated.filter((candidate) => candidate.correctPitch
    && Math.abs(candidate.deltaMs) <= exactPitchWindowMs
    && Math.abs(candidate.deltaMs) <= Math.abs(nearest.deltaMs) + pitchTimingSlackMs)
  return complete.length ? nearestInTime(complete) : nearest
}

function nearestInTime<T extends { deltaMs: number }>(candidates: T[]) {
  return candidates.reduce((best, candidate) => Math.abs(candidate.deltaMs) < Math.abs(best.deltaMs) ? candidate : best)
}
