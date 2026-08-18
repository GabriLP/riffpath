export type PitchReading = {
  frequency: number
  midi: number
  note: string
  cents: number
  confidence: number
  level: number
  detectedAtMs?: number
  capturedAtPerformanceMs?: number
  capturedAtAudioSeconds?: number
  analysisLatencyMs?: number
  onset?: boolean
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function frequencyToMidi(frequency: number, referenceA = 440): number {
  return Math.round(69 + 12 * Math.log2(frequency / referenceA))
}

export function midiToFrequency(midi: number, referenceA = 440): number {
  return referenceA * 2 ** ((midi - 69) / 12)
}

export function midiToNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${octave}`
}

export function detectPitch(buffer: Float32Array, sampleRate: number): PitchReading | null {
  let energy = 0
  let mean = 0
  for (const sample of buffer) mean += sample
  mean /= buffer.length
  for (const sample of buffer) energy += (sample - mean) ** 2
  const level = Math.sqrt(energy / buffer.length)
  if (level < 0.008) return null

  const minFrequency = 65
  const maxFrequency = 1200
  const minLag = Math.floor(sampleRate / maxFrequency)
  const analysisLength = Math.floor(buffer.length / 2)
  const maxLag = Math.min(Math.floor(sampleRate / minFrequency), analysisLength - 1)
  const difference = new Float32Array(maxLag + 1)
  const normalized = new Float32Array(maxLag + 1)

  for (let lag = 1; lag <= maxLag; lag += 1) {
    let sum = 0
    for (let index = 0; index < analysisLength; index += 1) {
      const delta = (buffer[index] - mean) - (buffer[index + lag] - mean)
      sum += delta * delta
    }
    difference[lag] = sum
  }

  normalized[0] = 1
  let runningSum = 0
  for (let lag = 1; lag <= maxLag; lag += 1) {
    runningSum += difference[lag]
    normalized[lag] = runningSum ? (difference[lag] * lag) / runningSum : 1
  }

  let bestLag = -1
  const threshold = 0.16
  for (let lag = minLag; lag < maxLag; lag += 1) {
    if (normalized[lag] < threshold && normalized[lag] <= normalized[lag + 1]) {
      bestLag = lag
      break
    }
  }
  if (bestLag < 0) {
    let bestValue = 1
    for (let lag = minLag; lag <= maxLag; lag += 1) {
      if (normalized[lag] < bestValue) {
        bestValue = normalized[lag]
        bestLag = lag
      }
    }
  }

  const confidence = bestLag > 0 ? 1 - normalized[bestLag] : 0
  if (bestLag < 0 || confidence < 0.7) return null

  const left = normalized[Math.max(minLag, bestLag - 1)]
  const center = normalized[bestLag]
  const right = normalized[Math.min(maxLag, bestLag + 1)]
  const divisor = left - 2 * center + right
  const refinedLag = divisor ? bestLag + (left - right) / (2 * divisor) : bestLag
  const frequency = sampleRate / refinedLag
  const midi = frequencyToMidi(frequency)
  const idealFrequency = midiToFrequency(midi)
  const cents = Math.round(1200 * Math.log2(frequency / idealFrequency))

  return {
    frequency,
    midi,
    note: midiToNote(midi),
    cents,
    confidence,
    level,
  }
}
