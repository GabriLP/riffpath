import type { ChordRole, LessonNote } from './lesson'

export type ChordRequirement = {
  kind: 'midi' | 'pitch-class'
  value: number
  role: ChordRole
  present: boolean
}

export function isChordTarget(note: LessonNote) {
  return Boolean(note.requiredMidis?.length || note.requiredPitchClasses?.length)
}

export function chordRequirements(note: LessonNote, playedMidis: readonly number[]): ChordRequirement[] {
  const exact = note.requiredMidis?.map((midi, index) => ({
    kind: 'midi' as const,
    value: midi,
    role: roleForMidi(note, midi, index),
    present: playedMidis.includes(midi),
  })) ?? []
  const pitchClasses = note.requiredPitchClasses?.map((pitchClass, index) => ({
    kind: 'pitch-class' as const,
    value: normalizePitchClass(pitchClass),
    role: roleForPitchClass(note, pitchClass, index),
    present: playedMidis.some((midi) => normalizePitchClass(midi) === normalizePitchClass(pitchClass)),
  })) ?? []
  return [...exact, ...pitchClasses]
}

export function chordMatches(note: LessonNote, playedMidis: readonly number[]) {
  const requirements = chordRequirements(note, playedMidis)
  return requirements.length > 0 && requirements.every((requirement) => requirement.present)
}

export function roleLabel(role: ChordRole) {
  if (role === 'root') return 'radice'
  if (role === 'third') return 'terza'
  if (role === 'fifth') return 'quinta'
  return 'ottava'
}

function roleForMidi(note: LessonNote, midi: number, index: number): ChordRole {
  return note.chordPositions?.find((position) => position.midi === midi)?.role ?? fallbackRole(index)
}

function roleForPitchClass(note: LessonNote, pitchClass: number, index: number): ChordRole {
  return note.chordPositions?.find((position) => normalizePitchClass(position.midi) === normalizePitchClass(pitchClass))?.role ?? fallbackRole(index)
}

function fallbackRole(index: number): ChordRole {
  return index === 0 ? 'root' : index === 1 ? 'third' : index === 2 ? 'fifth' : 'octave'
}

function normalizePitchClass(value: number) {
  return ((value % 12) + 12) % 12
}
