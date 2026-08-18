/// <reference lib="webworker" />
import { detectPitch } from './pitch'
import { centeredFramePerformanceMs, rmsLevel } from './audioFrame'
import { detectPolyphonicPitches } from './polyphonicPitch'

type PitchWork = {
  id: number
  samples: Float32Array
  sampleRate: number
  capturedAtAudioSeconds: number
  capturedAtPerformanceMs: number
  hopSize: number
  windowSize: number
}

type TunerConfig = { type: 'tuner'; enabled: boolean }

const POLYPHONIC_WINDOW_SIZE = 8192
const polyphonicWindow = new Float32Array(POLYPHONIC_WINDOW_SIZE)
let polyphonicFilled = 0
let polyphonicCadence = 0
let tunerEnabled = false

self.onmessage = (event: MessageEvent<PitchWork | TunerConfig>) => {
  if ('type' in event.data && event.data.type === 'tuner') {
    tunerEnabled = event.data.enabled
    return
  }
  const work = event.data as PitchWork
  const startedAt = performance.now()
  const reading = detectPitch(work.samples, work.sampleRate)
  const frameLevel = rmsLevel(work.samples)
  appendPolyphonicSamples(work.samples, work.hopSize)
  polyphonicCadence += 1
  const polyphonic = polyphonicFilled === POLYPHONIC_WINDOW_SIZE && polyphonicCadence % 4 === 0
    ? detectPolyphonicPitches(polyphonicWindow, work.sampleRate)
    : null
  const tunerReading = tunerEnabled && polyphonicFilled === POLYPHONIC_WINDOW_SIZE && polyphonicCadence % 4 === 0
    ? detectPitch(polyphonicWindow, work.sampleRate)
    : undefined
  self.postMessage({
    id: work.id,
    reading,
    tunerReading,
    capturedAtAudioSeconds: work.capturedAtAudioSeconds,
    capturedAtPerformanceMs: centeredFramePerformanceMs(work.capturedAtPerformanceMs, work.windowSize, work.sampleRate),
    frameLevel,
    polyphonic,
    analysisLatencyMs: performance.now() - startedAt,
  })
}

function appendPolyphonicSamples(samples: Float32Array, hopSize: number) {
  if (polyphonicFilled === 0) {
    const initial = samples.subarray(Math.max(0, samples.length - Math.min(samples.length, POLYPHONIC_WINDOW_SIZE)))
    polyphonicWindow.set(initial, POLYPHONIC_WINDOW_SIZE - initial.length)
    polyphonicFilled = initial.length
    return
  }
  const count = Math.min(hopSize, samples.length, POLYPHONIC_WINDOW_SIZE)
  polyphonicWindow.copyWithin(0, count)
  polyphonicWindow.set(samples.subarray(samples.length - count), POLYPHONIC_WINDOW_SIZE - count)
  polyphonicFilled = Math.min(POLYPHONIC_WINDOW_SIZE, polyphonicFilled + count)
}
