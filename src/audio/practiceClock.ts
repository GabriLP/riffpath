export type ClockPhase = 'idle' | 'count-in' | 'playing' | 'paused' | 'complete'

export type TimingKind = 'early' | 'perfect' | 'late'

export type TimingResult = {
  kind: TimingKind
  deltaMs: number
  score: number
}

export function beatFromElapsed(elapsedSeconds: number, bpm: number, speed: number) {
  return elapsedSeconds * (bpm / 60) * speed
}

export function millisecondsFromBeats(beats: number, bpm: number, speed: number) {
  return beats * (60_000 / (bpm * speed))
}

export function classifyTiming(deltaMs: number, perfectWindowMs = 90): TimingResult {
  const absolute = Math.abs(deltaMs)
  if (absolute <= perfectWindowMs) return { kind: 'perfect', deltaMs: Math.round(deltaMs), score: 1 }
  if (deltaMs < 0) return { kind: 'early', deltaMs: Math.round(deltaMs), score: absolute <= 240 ? 0.75 : 0.4 }
  return { kind: 'late', deltaMs: Math.round(deltaMs), score: absolute <= 240 ? 0.75 : 0.4 }
}

export function activeNoteIndex(beats: number[], currentBeat: number) {
  if (beats.length === 0) return 0
  let closest = 0
  let bestDistance = Number.POSITIVE_INFINITY
  beats.forEach((beat, index) => {
    const distance = Math.abs(beat - currentBeat)
    if (distance < bestDistance) {
      closest = index
      bestDistance = distance
    }
  })
  return closest
}
