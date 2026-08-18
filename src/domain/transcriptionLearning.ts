import type { TranscribedNote } from '../analysis/types'

export type TranscriptionCorrection = {
  pitchMidi: number
  predictedString: number | null
  predictedFret: number | null
  correctedString: number
  correctedFret: number
  onsetDeltaSeconds: number
  durationDeltaSeconds: number
  savedAt: number
}

export type FingeringPreference = { pitchMidi: number; string: number; fret: number; weight: number }

const STORAGE_KEY = 'riffpath-transcription-corrections-v1'
const MAX_CORRECTIONS = 600

export function readTranscriptionCorrections(storage: Pick<Storage, 'getItem'>): TranscriptionCorrection[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.filter(isCorrection).slice(0, MAX_CORRECTIONS)
  } catch {
    return []
  }
}

export function recordTranscriptionCorrections(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  predicted: TranscribedNote[],
  corrected: TranscribedNote[],
  savedAt = Date.now(),
) {
  const additions: TranscriptionCorrection[] = []
  const available = new Set(predicted.map((_, index) => index))
  for (const note of corrected) {
    if (note.string === null || note.fret === null) continue
    const match = nearestPrediction(note, predicted, available)
    if (match < 0) continue
    available.delete(match)
    const source = predicted[match]
    const changed = source.string !== note.string || source.fret !== note.fret
      || Math.abs(source.startTimeSeconds - note.startTimeSeconds) >= .01
      || Math.abs(source.durationSeconds - note.durationSeconds) >= .01
    if (!changed) continue
    additions.push({
      pitchMidi: note.pitchMidi,
      predictedString: source.string,
      predictedFret: source.fret,
      correctedString: note.string,
      correctedFret: note.fret,
      onsetDeltaSeconds: round3(note.startTimeSeconds - source.startTimeSeconds),
      durationDeltaSeconds: round3(note.durationSeconds - source.durationSeconds),
      savedAt,
    })
  }
  const next = [...additions.reverse(), ...readTranscriptionCorrections(storage)].slice(0, MAX_CORRECTIONS)
  storage.setItem(STORAGE_KEY, JSON.stringify(next))
  return additions.length
}

export function buildFingeringPreferences(corrections: TranscriptionCorrection[]): FingeringPreference[] {
  const counts = new Map<string, FingeringPreference>()
  corrections.forEach((item, index) => {
    const key = `${item.pitchMidi}:${item.correctedString}:${item.correctedFret}`
    const recency = Math.max(.25, 1 - index / Math.max(1, corrections.length))
    const previous = counts.get(key)
    counts.set(key, {
      pitchMidi: item.pitchMidi,
      string: item.correctedString,
      fret: item.correctedFret,
      weight: (previous?.weight ?? 0) + recency,
    })
  })
  return [...counts.values()]
}

function nearestPrediction(note: TranscribedNote, predicted: TranscribedNote[], available: Set<number>) {
  let best = -1
  let bestDistance = Infinity
  available.forEach((index) => {
    const candidate = predicted[index]
    if (candidate.pitchMidi !== note.pitchMidi) return
    const groupPenalty = candidate.onsetGroup === note.onsetGroup ? 0 : .2
    const distance = Math.abs(candidate.startTimeSeconds - note.startTimeSeconds) + groupPenalty
    if (distance < bestDistance) { best = index; bestDistance = distance }
  })
  return best
}

function isCorrection(value: unknown): value is TranscriptionCorrection {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<TranscriptionCorrection>
  return Number.isFinite(item.pitchMidi) && Number.isFinite(item.correctedString) && Number.isFinite(item.correctedFret)
    && Number.isFinite(item.onsetDeltaSeconds) && Number.isFinite(item.durationDeltaSeconds) && Number.isFinite(item.savedAt)
}

function round3(value: number) { return Math.round(value * 1_000) / 1_000 }
