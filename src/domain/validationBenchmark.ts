import type { ValidationTelemetryFrame, ValidationTelemetrySession } from './validationTelemetry'

export type ValidationExpectedEvent = { tMs: number; midi: number }

export type DetectorBenchmarkMetrics = {
  expectedEvents: number
  detectedOnsets: number
  truePositives: number
  missedEvents: number
  falsePositives: number
  precision: number
  recall: number
  f1: number
  pitchAccuracy: number
  timingMaeMs: number | null
  averageConfidence: number | null
  averageAnalysisLatencyMs: number | null
}

export type DetectorBenchmarkOptions = {
  onsetWindowMs?: number
  pitchToleranceSemitones?: number
}

/**
 * Compares detector onsets against a hand-annotated fixture. The matching is
 * one-to-one, so repeated notes cannot inflate the score by matching the same
 * target more than once.
 */
export function evaluateDetectorFixture(
  expected: ValidationExpectedEvent[],
  frames: ValidationTelemetryFrame[],
  options: DetectorBenchmarkOptions = {},
): DetectorBenchmarkMetrics {
  const onsetWindowMs = options.onsetWindowMs ?? 90
  const pitchTolerance = options.pitchToleranceSemitones ?? 0
  const detected = frames
    .filter((frame) => frame.onset && frame.pitchMidi !== null)
    .sort((left, right) => left.tMs - right.tMs)
  const used = new Set<number>()
  const timingErrors: number[] = []
  let truePositives = 0
  let pitchMatches = 0
  let timedMatches = 0

  detected.forEach((frame) => {
    const candidates = expected
      .map((event, index) => ({ event, index, delta: frame.tMs - event.tMs }))
      .filter(({ index, delta }) => !used.has(index) && Math.abs(delta) <= onsetWindowMs)
      .sort((left, right) => Math.abs(left.delta) - Math.abs(right.delta))
    const candidate = candidates[0]
    if (!candidate) return
    used.add(candidate.index)
    timedMatches += 1
    if (Math.abs((frame.pitchMidi ?? 0) - candidate.event.midi) <= pitchTolerance) {
      truePositives += 1
      pitchMatches += 1
      timingErrors.push(Math.abs(candidate.delta))
    }
  })

  const falsePositives = Math.max(0, detected.length - truePositives)
  const missedEvents = Math.max(0, expected.length - truePositives)
  const precision = percentage(truePositives, detected.length)
  const recall = percentage(truePositives, expected.length)
  const f1 = precision + recall ? Math.round((2 * precision * recall) / (precision + recall)) : 0
  return {
    expectedEvents: expected.length,
    detectedOnsets: detected.length,
    truePositives,
    missedEvents,
    falsePositives,
    precision,
    recall,
    f1,
    pitchAccuracy: percentage(pitchMatches, timedMatches),
    timingMaeMs: timingErrors.length ? Math.round(average(timingErrors) * 10) / 10 : null,
    averageConfidence: averageNullable(detected.map((frame) => frame.confidence)),
    averageAnalysisLatencyMs: averageNullable(frames.map((frame) => frame.analysisLatencyMs)),
  }
}

export function expectedEventsFromSession(session: ValidationTelemetrySession): ValidationExpectedEvent[] {
  const msPerBeat = 60_000 / Math.max(1, session.lesson.bpm) / Math.max(.01, session.lesson.speedPercent / 100)
  return session.lesson.targets.map((target) => ({ tMs: target.beat * msPerBeat, midi: target.midi }))
}

export function evaluateValidationSession(session: ValidationTelemetrySession, options?: DetectorBenchmarkOptions) {
  return evaluateDetectorFixture(expectedEventsFromSession(session), session.frames, options)
}

function percentage(numerator: number, denominator: number) {
  return denominator > 0 ? Math.round(numerator / denominator * 100) : 0
}

function average(values: number[]) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0 }

function averageNullable(values: Array<number | null>) {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value))
  return valid.length ? Math.round(average(valid) * 10) / 10 : null
}
