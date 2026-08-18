import { detectPitch, midiToFrequency } from '../audio/pitch'
import { classifyTiming } from '../audio/practiceClock'
import { assessInputQuality } from '../audio/inputQuality'

export type VirtualLabCheck = { id: string; label: string; passed: boolean; detail: string }
export type VirtualLabReport = { checks: VirtualLabCheck[]; passed: number; total: number }

const SAMPLE_RATE = 48_000
const PITCHES = [40, 43, 45, 47, 52, 57, 64]

export function runVirtualLab(): VirtualLabReport {
  const checks: VirtualLabCheck[] = PITCHES.map((midi) => {
    const reading = detectPitch(guitarWave(midi, .22), SAMPLE_RATE)
    return { id: `pitch-${midi}`, label: `Pitch MIDI ${midi}`, passed: reading?.midi === midi, detail: reading ? `${reading.note} · ${reading.frequency.toFixed(1)} Hz · ${Math.round(reading.confidence * 100)}%` : 'non rilevato' }
  })
  const weak = detectPitch(guitarWave(40, .004), SAMPLE_RATE)
  checks.push({ id: 'weak', label: 'Segnale sotto soglia', passed: weak === null, detail: weak ? 'falso positivo' : 'silenzio ignorato' })
  const hotQuality = assessInputQuality(Array.from({ length: 12 }, () => ({ level: .71, confidence: .96 })))
  checks.push({ id: 'hot', label: 'Clipping', passed: hotQuality.status === 'hot', detail: hotQuality.label })
  const noisyQuality = assessInputQuality(Array.from({ length: 12 }, (_, index) => ({ level: .14, confidence: index < 3 ? .9 : .2 })))
  checks.push({ id: 'noise', label: 'Rumore instabile', passed: noisyQuality.status === 'unstable', detail: noisyQuality.label })
  ;[[-180, 'early'], [0, 'perfect'], [190, 'late']].forEach(([delta, expected]) => {
    const timing = classifyTiming(delta as number)
    checks.push({ id: `timing-${delta}`, label: `Timing ${delta} ms`, passed: timing.kind === expected, detail: timing.kind })
  })
  return { checks, passed: checks.filter((check) => check.passed).length, total: checks.length }
}

function guitarWave(midi: number, gain: number, size = 4096) {
  const frequency = midiToFrequency(midi)
  return Float32Array.from({ length: size }, (_, index) => {
    const time = index / SAMPLE_RATE
    const attack = Math.min(1, index / 160)
    return attack * gain * (Math.sin(2 * Math.PI * frequency * time) + .12 * Math.sin(4 * Math.PI * frequency * time + .2) + .045 * Math.sin(6 * Math.PI * frequency * time + .35))
  })
}
