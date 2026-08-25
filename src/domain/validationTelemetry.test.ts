import { describe, expect, it } from 'vitest'
import { evaluateDetectorFixture } from './validationBenchmark'
import { ValidationTelemetryRecorder, createValidationSession, serializeValidationExport, validationCsv, type ValidationAudioSnapshot } from './validationTelemetry'
import { starterLesson } from './lesson'

const audio: ValidationAudioSnapshot = {
  status: 'listening', backend: 'asio' as const, sourceMode: 'hardware', inputChannel: 2,
  selectedInputDeviceId: 'scarlett', selectedOutputDeviceId: 'fio', asioDriver: 'Focusrite USB ASIO',
  sampleRate: 48_000, inputSampleRate: 48_000, windowSize: 2_048, hopSize: 512, cadenceMs: 10.7,
  deviceLatencyMs: 4, baseLatencyMs: 0, outputLatencyMs: 4, monitoringLatencyMs: 8,
  analysisLatencyMs: 3, droppedWindows: 0, signalQuality: { status: 'good', label: 'Buono', hint: '', level: .8, voicedRatio: .9 },
}

describe('validation telemetry', () => {
  it('records a compact frame stream and preserves attempts', () => {
    const session = createValidationSession({ lesson: starterLesson, speedPercent: 100, mode: 'guide', calibrationMs: 0, playback: { loopEnabled: false, loopStartBeat: 0, loopEndBeat: 4, metronome: true, backingEnabled: false }, audio })
    const recorder = new ValidationTelemetryRecorder(session)
    recorder.recordFrame({ source: 'asio', capturedAtPerformanceMs: performance.now(), level: .2, pitchMidi: 40, frequencyHz: 82.4, cents: 0, confidence: .9, onset: true, analysisLatencyMs: 2, polyphonicMidis: [] })
    recorder.recordAttempts([{ noteId: 'n0', expectedMidi: 40, playedMidi: 40, deltaMs: 4, correctPitch: true }])
    const result = recorder.finish()
    expect(result.status).toBe('completed')
    expect(result.frames).toHaveLength(1)
    expect(result.attempts[0].noteId).toBe('n0')
    expect(JSON.parse(serializeValidationExport([result])).schemaVersion).toBe(1)
    expect(validationCsv([result])).toContain('sessionId,lessonId')
  })

  it('measures one-to-one precision and timing against golden events', () => {
    const metrics = evaluateDetectorFixture(
      [{ tMs: 100, midi: 40 }, { tMs: 300, midi: 42 }],
      [
        { source: 'asio', tMs: 108, level: .2, pitchMidi: 40, frequencyHz: 82, cents: 0, confidence: .9, onset: true, analysisLatencyMs: 2, polyphonicMidis: [] },
        { source: 'asio', tMs: 297, level: .2, pitchMidi: 42, frequencyHz: 92, cents: 0, confidence: .8, onset: true, analysisLatencyMs: 3, polyphonicMidis: [] },
        { source: 'asio', tMs: 800, level: .1, pitchMidi: 45, frequencyHz: 110, cents: 0, confidence: .8, onset: true, analysisLatencyMs: 3, polyphonicMidis: [] },
      ],
    )
    expect(metrics.truePositives).toBe(2)
    expect(metrics.missedEvents).toBe(0)
    expect(metrics.falsePositives).toBe(1)
    expect(metrics.precision).toBe(67)
    expect(metrics.recall).toBe(100)
    expect(metrics.timingMaeMs).toBe(5.5)
  })
})
