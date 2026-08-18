export type TonePresetId = 'clean' | 'crunch' | 'high-gain'

export type TonePreset = {
  id: TonePresetId
  label: string
  character: string
  inputGain: number
  drive: number
  bassDb: number
  midDb: number
  midFrequency: number
  trebleDb: number
  presenceDb: number
  lowCutHz: number
  highCutHz: number
  cabinetMix: number
  roomMix: number
  delayMix: number
  delaySeconds: number
  feedback: number
  outputGain: number
  gateThreshold: number
}

export type ToneSuggestion = {
  preset: TonePresetId
  confidence: number
  brightness: number
  crestFactor: number
  dynamicRangeDb: number
  rationale: string
}

export const tonePresets: Record<TonePresetId, TonePreset> = {
  clean: {
    id: 'clean', label: 'Clean', character: 'Aperto, dinamico, brillante',
    inputGain: 1.05, drive: .35, bassDb: 1.5, midDb: -.5, midFrequency: 850,
    trebleDb: 1.8, presenceDb: 1.2, lowCutHz: 70, highCutHz: 11_500,
    cabinetMix: .34, roomMix: .08, delayMix: 0, delaySeconds: .24, feedback: .16,
    outputGain: .72, gateThreshold: .004,
  },
  crunch: {
    id: 'crunch', label: 'Crunch', character: 'Medie presenti, breakup reattivo',
    inputGain: 1.75, drive: 4.8, bassDb: 1, midDb: 2.4, midFrequency: 920,
    trebleDb: .4, presenceDb: 1.7, lowCutHz: 78, highCutHz: 8_200,
    cabinetMix: .62, roomMix: .055, delayMix: .025, delaySeconds: .22, feedback: .13,
    outputGain: .52, gateThreshold: .006,
  },
  'high-gain': {
    id: 'high-gain', label: 'High Gain', character: 'Compatto, saturo, controllato',
    inputGain: 2.35, drive: 13.5, bassDb: 2.2, midDb: -.8, midFrequency: 760,
    trebleDb: -.7, presenceDb: 2.8, lowCutHz: 88, highCutHz: 7_100,
    cabinetMix: .78, roomMix: .035, delayMix: .018, delaySeconds: .19, feedback: .1,
    outputGain: .4, gateThreshold: .011,
  },
}

export function makeDriveCurve(amount: number, size = 4096) {
  const safeAmount = Math.max(0, Math.min(30, amount))
  const curve = new Float32Array(Math.max(32, size))
  const normalizer = Math.tanh(1 + safeAmount)
  for (let index = 0; index < curve.length; index += 1) {
    const x = index * 2 / (curve.length - 1) - 1
    curve[index] = Math.tanh(x * (1 + safeAmount)) / normalizer
  }
  return curve
}

export function analyzeToneProfile(samples: Float32Array, sampleRate: number): ToneSuggestion {
  if (!samples.length || sampleRate <= 0) return suggestion('clean', 0, 0, 0, 0)
  const chunkSize = Math.min(2048, samples.length)
  const chunkCount = Math.min(64, Math.max(1, Math.floor(samples.length / chunkSize)))
  const rmsFrames: number[] = []
  let energy = 0
  let differenceEnergy = 0
  let peak = 0
  let count = 0

  for (let chunk = 0; chunk < chunkCount; chunk += 1) {
    const start = Math.min(samples.length - chunkSize, Math.floor(chunk * Math.max(0, samples.length - chunkSize) / Math.max(1, chunkCount - 1)))
    let frameEnergy = 0
    let previous = samples[start]
    for (let offset = 0; offset < chunkSize; offset += 1) {
      const value = samples[start + offset]
      frameEnergy += value * value
      peak = Math.max(peak, Math.abs(value))
      if (offset) differenceEnergy += (value - previous) ** 2
      previous = value
    }
    energy += frameEnergy
    count += chunkSize
    rmsFrames.push(Math.sqrt(frameEnergy / chunkSize))
  }

  const rms = Math.sqrt(energy / Math.max(1, count))
  if (rms < 1e-5) return suggestion('clean', 0, 0, 0, 0)
  const crestFactor = peak / rms
  const brightness = Math.max(0, Math.min(1, differenceEnergy / Math.max(1e-9, energy * 4)))
  const sorted = rmsFrames.filter((value) => value > 1e-5).sort((a, b) => a - b)
  const low = percentile(sorted, .2) || rms
  const high = percentile(sorted, .9) || rms
  const dynamicRangeDb = Math.max(0, Math.min(40, 20 * Math.log10(high / Math.max(1e-6, low))))
  const compression = clamp01((6.2 - crestFactor) / 3.6)
  const harmonics = clamp01((brightness - .018) / .13)
  const density = clamp01((11 - dynamicRangeDb) / 11)
  const driveScore = compression * .55 + harmonics * .25 + density * .2
  const preset: TonePresetId = driveScore >= .68 ? 'high-gain' : driveScore >= .38 ? 'crunch' : 'clean'
  const boundaryDistance = preset === 'clean' ? .38 - driveScore : preset === 'crunch' ? Math.min(driveScore - .38, .68 - driveScore) : driveScore - .68
  const confidence = Math.round(clamp01(.48 + Math.abs(boundaryDistance) * 1.4) * 100) / 100
  return suggestion(preset, confidence, brightness, crestFactor, dynamicRangeDb)
}

export function estimateMonitoringLatencyMs({
  deviceLatencyMs, baseLatencySeconds, outputLatencySeconds, renderQuantum = 128, sampleRate,
}: {
  deviceLatencyMs: number | null
  baseLatencySeconds: number
  outputLatencySeconds: number
  renderQuantum?: number
  sampleRate: number
}) {
  const input = Math.max(0, deviceLatencyMs ?? 0)
  const graph = sampleRate > 0 ? renderQuantum / sampleRate * 1000 : 0
  return Math.round((input + Math.max(0, baseLatencySeconds) * 1000 + Math.max(0, outputLatencySeconds) * 1000 + graph) * 10) / 10
}

function suggestion(preset: TonePresetId, confidence: number, brightness: number, crestFactor: number, dynamicRangeDb: number): ToneSuggestion {
  const rationale = preset === 'high-gain'
    ? 'Segnale denso e compresso: punto di partenza high gain.'
    : preset === 'crunch'
      ? 'Armoniche e dinamica indicano un breakup moderato.'
      : 'Transienti e dinamica suggeriscono una catena pulita.'
  return {
    preset, confidence,
    brightness: Math.round(brightness * 1000) / 1000,
    crestFactor: Math.round(crestFactor * 100) / 100,
    dynamicRangeDb: Math.round(dynamicRangeDb * 10) / 10,
    rationale,
  }
}

function percentile(sorted: number[], ratio: number) {
  if (!sorted.length) return 0
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio))]
}

function clamp01(value: number) { return Math.max(0, Math.min(1, value)) }
