import { frequencyToMidi, midiToFrequency, midiToNote, type PitchReading } from '../audio/pitch'

export type TunerMode = 'standard' | 'chromatic'
export type TunerStatus = 'settling' | 'flat' | 'close' | 'in-tune' | 'sharp'

export type TunerTarget = {
  id: string
  note: string
  midi: number
  frequency: number
  stringNumber: number | null
}

export type TunerMeasurement = {
  target: TunerTarget
  frequency: number
  cents: number
  confidence: number
  jitterCents: number
  sampleCount: number
  stable: boolean
  status: TunerStatus
}

export const STANDARD_TUNING = [
  { stringNumber: 6, midi: 40, note: 'E2' },
  { stringNumber: 5, midi: 45, note: 'A2' },
  { stringNumber: 4, midi: 50, note: 'D3' },
  { stringNumber: 3, midi: 55, note: 'G3' },
  { stringNumber: 2, midi: 59, note: 'B3' },
  { stringNumber: 1, midi: 64, note: 'E4' },
] as const

export function centsFromFrequency(frequency: number, targetFrequency: number) {
  return 1200 * Math.log2(frequency / targetFrequency)
}

export function tunerTarget(frequency: number, mode: TunerMode, referenceA = 440): TunerTarget {
  if (mode === 'chromatic') {
    const midi = frequencyToMidi(frequency, referenceA)
    return { id: `midi-${midi}`, note: midiToNote(midi), midi, frequency: midiToFrequency(midi, referenceA), stringNumber: null }
  }
  const candidate = STANDARD_TUNING
    .map((string) => ({ string, frequency: midiToFrequency(string.midi, referenceA) }))
    .sort((left, right) => Math.abs(centsFromFrequency(frequency, left.frequency)) - Math.abs(centsFromFrequency(frequency, right.frequency)))[0]
  return {
    id: `string-${candidate.string.stringNumber}`,
    note: candidate.string.note,
    midi: candidate.string.midi,
    frequency: candidate.frequency,
    stringNumber: candidate.string.stringNumber,
  }
}

export function buildTunerMeasurement(readings: readonly PitchReading[], mode: TunerMode, referenceA = 440): TunerMeasurement | null {
  const usable = readings.filter((reading) => reading.confidence >= .78 && reading.level >= .006 && Number.isFinite(reading.frequency))
  const latest = usable.at(-1)
  if (!latest) return null
  const latestTarget = tunerTarget(latest.frequency, mode, referenceA)
  const matching: PitchReading[] = []
  for (let index = usable.length - 1; index >= 0 && matching.length < 9; index -= 1) {
    const reading = usable[index]
    if (tunerTarget(reading.frequency, mode, referenceA).id !== latestTarget.id) break
    matching.unshift(reading)
  }
  const centsSamples = matching.map((reading) => centsFromFrequency(reading.frequency, latestTarget.frequency))
  const cents = median(centsSamples)
  const jitterCents = median(centsSamples.map((value) => Math.abs(value - cents)))
  const confidence = matching.reduce((sum, reading) => sum + reading.confidence, 0) / matching.length
  const stable = matching.length >= 5 && jitterCents <= 2.5 && confidence >= .82
  const absoluteCents = Math.abs(cents)
  const status: TunerStatus = !stable ? 'settling' : absoluteCents <= 3 ? 'in-tune' : absoluteCents <= 8 ? 'close' : cents < 0 ? 'flat' : 'sharp'
  return {
    target: latestTarget,
    frequency: median(matching.map((reading) => reading.frequency)),
    cents: Math.round(cents * 10) / 10,
    confidence,
    jitterCents: Math.round(jitterCents * 10) / 10,
    sampleCount: matching.length,
    stable,
    status,
  }
}

function median(values: readonly number[]) {
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
