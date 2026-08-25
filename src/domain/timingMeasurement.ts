/**
 * Timing used by the exercise scorer.
 *
 * rawDeltaMs is measured from the audio-capture timestamp to the lesson beat.
 * Input/output latency are hardware path estimates, never player-reaction
 * calibration. Keeping both values makes the score auditable later.
 */
export type TimingMeasurement = {
  rawDeltaMs: number
  inputLatencyMs: number
  outputLatencyMs: number
  hardwareOffsetMs: number
  effectiveDeltaMs: number
}

function safeLatency(value: number | null | undefined) {
  return Number.isFinite(value) && value! > 0 ? value! : 0
}

export function measureExerciseTiming(rawDeltaMs: number, inputLatencyMs: number | null | undefined, outputLatencyMs: number | null | undefined, verifiedHardwareOffsetMs?: number | null): TimingMeasurement {
  const input = safeLatency(inputLatencyMs)
  const output = safeLatency(outputLatencyMs)
  const verified = safeLatency(verifiedHardwareOffsetMs)
  const hardwareOffsetMs = verified > 0 ? verified : input + output
  return {
    rawDeltaMs,
    inputLatencyMs: input,
    outputLatencyMs: output,
    hardwareOffsetMs,
    effectiveDeltaMs: rawDeltaMs - hardwareOffsetMs,
  }
}
