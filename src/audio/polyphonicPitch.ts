import { midiToFrequency, midiToNote } from './pitch'

export type PolyphonicPitch = {
  midi: number
  note: string
  frequency: number
  strength: number
}

export type PolyphonicReading = {
  pitches: PolyphonicPitch[]
  capturedAtPerformanceMs?: number
  onset?: boolean
}

export function detectPolyphonicPitches(
  samples: Float32Array,
  sampleRate: number,
  minimumMidi = 40,
  maximumMidi = 76,
): PolyphonicPitch[] {
  if (samples.length < 256 || signalRms(samples) < .008) return []
  let mean = 0
  for (const sample of samples) mean += sample
  mean /= samples.length
  const windowed = new Float32Array(samples.length)
  let windowSum = 0
  for (let index = 0; index < samples.length; index += 1) {
    const window = .5 - .5 * Math.cos(2 * Math.PI * index / (samples.length - 1))
    windowed[index] = (samples[index] - mean) * window
    windowSum += window
  }

  const amplitudes = Array.from({ length: maximumMidi - minimumMidi + 1 }, (_, index) => {
    const midi = minimumMidi + index
    const frequency = midiToFrequency(midi)
    return Math.max(
      spectralAmplitude(windowed, sampleRate, frequency * 2 ** (-22 / 1200), windowSum),
      spectralAmplitude(windowed, sampleRate, frequency, windowSum),
      spectralAmplitude(windowed, sampleRate, frequency * 2 ** (22 / 1200), windowSum),
    )
  })
  const sorted = [...amplitudes].sort((a, b) => a - b)
  const noiseFloor = sorted[Math.floor(sorted.length * .45)] ?? 0
  const peak = Math.max(...amplitudes, 0)
  if (peak <= 0) return []

  const candidates = amplitudes
    .map((amplitude, index) => ({ midi: minimumMidi + index, amplitude, index }))
    .filter(({ amplitude, index }) => {
      const left = amplitudes[index - 1] ?? 0
      const right = amplitudes[index + 1] ?? 0
      return amplitude >= peak * .075
        && amplitude >= noiseFloor * 2.6
        && amplitude >= left * .82
        && amplitude >= right * .82
    })
  return candidates
    .filter((candidate) => !candidates.some((lower) =>
      candidate.midi - lower.midi === 19 && lower.amplitude >= candidate.amplitude * 1.8,
    ))
    .sort((a, b) => b.amplitude - a.amplitude)
    .slice(0, 6)
    .map(({ midi, amplitude }) => ({
      midi,
      note: midiToNote(midi),
      frequency: midiToFrequency(midi),
      strength: Math.round(amplitude / peak * 1_000) / 1_000,
    }))
    .sort((a, b) => a.midi - b.midi)
}

function spectralAmplitude(samples: Float32Array, sampleRate: number, frequency: number, windowSum: number) {
  let real = 0
  let imaginary = 0
  const angular = 2 * Math.PI * frequency / sampleRate
  const cosineStep = Math.cos(angular)
  const sineStep = Math.sin(angular)
  let cosine = 1
  let sine = 0
  for (let index = 0; index < samples.length; index += 1) {
    real += samples[index] * cosine
    imaginary -= samples[index] * sine
    const nextCosine = cosine * cosineStep - sine * sineStep
    sine = sine * cosineStep + cosine * sineStep
    cosine = nextCosine
  }
  return windowSum ? Math.hypot(real, imaginary) / windowSum : 0
}

function signalRms(samples: Float32Array) {
  let total = 0
  for (const sample of samples) total += sample * sample
  return Math.sqrt(total / samples.length)
}
