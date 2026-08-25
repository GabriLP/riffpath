/**
 * Compact, structured output of the input detector.
 *
 * This deliberately does not contain audio samples. It is safe to keep locally
 * and is enough to measure pitch/onset behaviour, timing and detector latency.
 */
export type InputTelemetryFrame = {
  source: 'asio' | 'wasapi'
  capturedAtPerformanceMs: number
  capturedAtAudioSeconds?: number
  level: number
  pitchMidi: number | null
  frequencyHz: number | null
  cents: number | null
  confidence: number | null
  onset: boolean
  analysisLatencyMs: number | null
  polyphonicMidis: number[]
}

export type InputTelemetryListener = (frame: InputTelemetryFrame) => void
