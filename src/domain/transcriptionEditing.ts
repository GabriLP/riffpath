import type { TranscribedNote } from '../analysis/types'

export type BeatGrid = 1 | 0.5 | 0.25 | 'free'

export type TranscriptionSection = {
  startSeconds: number
  endSeconds: number
}

export function normalizeSection(startSeconds: number, lengthBeats: number, bpm: number, songDurationSeconds: number): TranscriptionSection {
  const safeBpm = clamp(Math.round(bpm || 90), 40, 220)
  const duration = Math.max(0, songDurationSeconds)
  const requestedLength = Math.max(4, lengthBeats) * 60 / safeBpm
  const length = Math.min(duration || requestedLength, requestedLength)
  const start = clamp(startSeconds, 0, Math.max(0, duration - length))
  return { startSeconds: start, endSeconds: Math.min(duration, start + length) }
}

export function notesInSection<T extends TranscribedNote>(notes: T[], section: TranscriptionSection): T[] {
  return notes.filter((note) => note.startTimeSeconds >= section.startSeconds && note.startTimeSeconds < section.endSeconds)
}

export function earliestPlayableSecond(notes: TranscribedNote[]) {
  const starts = notes
    .filter((note) => note.string !== null && note.fret !== null)
    .map((note) => note.startTimeSeconds)
  return starts.length ? Math.min(...starts) : 0
}

export function secondsToBeat(seconds: number, sectionStartSeconds: number, bpm: number, grid: BeatGrid) {
  const raw = (seconds - sectionStartSeconds) / (60 / bpm)
  return quantizeBeat(Math.max(0, raw), grid)
}

export function durationToBeats(seconds: number, bpm: number, grid: BeatGrid) {
  const raw = Math.max(0, seconds) / (60 / bpm)
  const minimum = grid === 'free' ? .125 : grid
  return Math.max(minimum, quantizeBeat(raw, grid))
}

export function beatToSeconds(beat: number, sectionStartSeconds: number, bpm: number) {
  return sectionStartSeconds + Math.max(0, beat) * 60 / bpm
}

export function beatsToDuration(beats: number, bpm: number) {
  return Math.max(.125, beats) * 60 / bpm
}

export function gridLabel(grid: BeatGrid) {
  return grid === 1 ? '1/4' : grid === .5 ? '1/8' : grid === .25 ? '1/16' : 'libera'
}

function quantizeBeat(value: number, grid: BeatGrid) {
  if (grid === 'free') return Math.round(value * 1_000) / 1_000
  return Math.round(value / grid) * grid
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, Number.isFinite(value) ? value : minimum))
}
