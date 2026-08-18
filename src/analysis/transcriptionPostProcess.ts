import type { TranscribedNote, TranscriptionReviewReason } from './types'

export type RawTranscribedNote = Omit<TranscribedNote, 'string' | 'fret'>

const MIN_GUITAR_MIDI = 40
const MAX_GUITAR_MIDI = 88
const ONSET_GROUP_SECONDS = 0.055
const MERGE_GAP_SECONDS = 0.035

export function refineTranscription(input: RawTranscribedNote[]): RawTranscribedNote[] {
  const sanitized = input
    .filter(isFiniteNote)
    .filter((note) => note.pitchMidi >= MIN_GUITAR_MIDI && note.pitchMidi <= MAX_GUITAR_MIDI)
    .map((note) => ({
      ...note,
      startTimeSeconds: Math.max(0, note.startTimeSeconds),
      durationSeconds: Math.max(0.025, note.durationSeconds),
      amplitude: clamp01(note.amplitude),
      pitchBends: Array.isArray(note.pitchBends) ? note.pitchBends.filter(Number.isFinite) : [],
    }))
    .sort((a, b) => a.startTimeSeconds - b.startTimeSeconds || a.pitchMidi - b.pitchMidi)

  const merged = mergeFragmentedNotes(sanitized)
  const grouped = assignOnsetGroups(merged)
  return grouped.map(addReliability)
}

function mergeFragmentedNotes(notes: RawTranscribedNote[]) {
  const result: RawTranscribedNote[] = []
  for (const note of notes) {
    const previous = [...result].reverse().find((candidate) => candidate.pitchMidi === note.pitchMidi)
    const previousEnd = previous ? previous.startTimeSeconds + previous.durationSeconds : -Infinity
    if (previous && note.startTimeSeconds <= previousEnd + MERGE_GAP_SECONDS) {
      const end = Math.max(previousEnd, note.startTimeSeconds + note.durationSeconds)
      const totalWeight = Math.max(0.001, previous.durationSeconds + note.durationSeconds)
      previous.amplitude = (previous.amplitude * previous.durationSeconds + note.amplitude * note.durationSeconds) / totalWeight
      previous.durationSeconds = end - previous.startTimeSeconds
      previous.pitchBends = [...previous.pitchBends, ...note.pitchBends]
      continue
    }
    result.push({ ...note })
  }
  return result
}

function assignOnsetGroups(notes: RawTranscribedNote[]) {
  let group = -1
  let anchor = -Infinity
  return notes.map((note) => {
    if (note.startTimeSeconds - anchor > ONSET_GROUP_SECONDS) {
      group += 1
      anchor = note.startTimeSeconds
    }
    return { ...note, onsetGroup: group }
  })
}

function addReliability(note: RawTranscribedNote): RawTranscribedNote {
  const amplitudeScore = clamp01((note.amplitude - 0.18) / 0.55)
  const durationScore = clamp01((note.durationSeconds - 0.035) / 0.18)
  const bendSpread = robustSpread(note.pitchBends)
  const bendScore = clamp01(1 - bendSpread / 3.5)
  const confidence = round3(amplitudeScore * 0.58 + durationScore * 0.24 + bendScore * 0.18)
  const reviewReasons: TranscriptionReviewReason[] = []
  if (amplitudeScore < 0.35) reviewReasons.push('weak')
  if (note.durationSeconds < 0.07) reviewReasons.push('short')
  if (bendSpread > 3.5) reviewReasons.push('unstable-bend')
  return { ...note, confidence, reviewReasons }
}

function robustSpread(values: number[]) {
  if (values.length < 3) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return (sorted[Math.floor(sorted.length * 0.9)] ?? 0) - (sorted[Math.floor(sorted.length * 0.1)] ?? 0)
}

function isFiniteNote(note: RawTranscribedNote) {
  return Number.isFinite(note.startTimeSeconds)
    && Number.isFinite(note.durationSeconds)
    && Number.isFinite(note.pitchMidi)
    && Number.isFinite(note.amplitude)
    && note.durationSeconds > 0
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value))
}

function round3(value: number) {
  return Math.round(value * 1_000) / 1_000
}
