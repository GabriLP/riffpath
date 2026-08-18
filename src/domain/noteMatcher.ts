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
}: {
  notes: LessonNote[]
  playedMidi: number
  beat: number
  bpm: number
  speed: number
  consumedIds: ReadonlySet<string>
  earlyWindowMs?: number
  lateWindowMs?: number
}): NoteMatch | null {
  const candidates = notes
    .filter((note) => !consumedIds.has(note.id) && !isChordTarget(note))
    .map((note) => ({ note, deltaMs: millisecondsFromBeats(beat - note.beat, bpm, speed) }))
    .filter(({ deltaMs }) => deltaMs >= -earlyWindowMs && deltaMs <= lateWindowMs)

  if (!candidates.length) return null
  const matchingPitch = candidates.filter(({ note }) => note.midi === playedMidi)
  const pool = matchingPitch.length ? matchingPitch : candidates
  const selected = pool.reduce((best, candidate) =>
    Math.abs(candidate.deltaMs) < Math.abs(best.deltaMs) ? candidate : best,
  )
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
}: {
  notes: LessonNote[]
  playedMidis: number[]
  beat: number
  bpm: number
  speed: number
  consumedIds: ReadonlySet<string>
  earlyWindowMs?: number
  lateWindowMs?: number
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
  const complete = evaluated.filter((candidate) => candidate.correctPitch)
  const pool = complete.length ? complete : evaluated
  return pool.reduce((best, candidate) =>
    Math.abs(candidate.deltaMs) < Math.abs(best.deltaMs) ? candidate : best,
  )
}
