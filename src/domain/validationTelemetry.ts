import type { InputTelemetryFrame } from '../audio/inputTelemetry'
import type { InputDiagnostics } from '../audio/useGuitarInput'
import type { Lesson } from './lesson'
import type { NoteAttempt } from './sessionAnalytics'

export const VALIDATION_SCHEMA_VERSION = 1
export const VALIDATION_MAX_FRAMES = 45_000

export type ValidationTarget = {
  id: string
  sourceNoteId?: string
  midi: number
  string: number
  fret: number
  beat: number
  duration: number
  technique?: string
  requiredMidis?: number[]
  requiredPitchClasses?: number[]
}

export type ValidationAttempt = {
  noteId: string | null
  expectedMidi: number | null
  playedMidi: number
  playedMidis?: number[]
  missingRoles?: string[]
  kind?: 'target' | 'extra'
  deltaMs: number | null
  rawDeltaMs?: number | null
  hardwareOffsetMs?: number
  correctPitch: boolean
  capturedAtPerformanceMs?: number
}

export type ValidationAudioSnapshot = {
  status: string
  backend: InputDiagnostics['audioBackend']
  sourceMode: string
  inputChannel: number
  selectedInputDeviceId: string
  selectedOutputDeviceId: string
  asioDriver: string
  sampleRate: number
  inputSampleRate: number | null
  windowSize: number
  hopSize: number
  cadenceMs: number
  deviceLatencyMs: number | null
  baseLatencyMs: number
  outputLatencyMs: number
  monitoringLatencyMs: number | null
  analysisLatencyMs: number
  droppedWindows: number
  signalQuality: InputDiagnostics['signalQuality']
}

export type ValidationSessionStatus = 'completed' | 'cancelled' | 'interrupted'

export type ValidationTelemetryFrame = {
  source: InputTelemetryFrame['source']
  tMs: number
  audioSeconds?: number
  level: number
  pitchMidi: number | null
  frequencyHz: number | null
  cents: number | null
  confidence: number | null
  onset: boolean
  analysisLatencyMs: number | null
  polyphonicMidis: number[]
}

export type ValidationTelemetrySession = {
  schemaVersion: typeof VALIDATION_SCHEMA_VERSION
  id: string
  startedAt: string
  endedAt: string | null
  status: ValidationSessionStatus
  lesson: {
    id: string
    title: string
    bpm: number
    speedPercent: number
    durationBeats: number
    mode: string
    targets: ValidationTarget[]
  }
  playback: {
    loopEnabled: boolean
    loopStartBeat: number
    loopEndBeat: number
    metronome: boolean
    backingEnabled: boolean
  }
  calibrationMs: number
  audio: ValidationAudioSnapshot
  attempts: ValidationAttempt[]
  frames: ValidationTelemetryFrame[]
  frameCount: number
  truncatedFrames: number
}

export type ValidationTelemetrySummary = {
  sessions: number
  completed: number
  frames: number
  attempts: number
  lastSessionAt: string | null
}

export function createValidationSession({
  lesson,
  speedPercent,
  mode,
  calibrationMs,
  playback,
  audio,
}: {
  lesson: Lesson
  speedPercent: number
  mode: string
  calibrationMs: number
  playback: ValidationTelemetrySession['playback']
  audio: ValidationAudioSnapshot
}) {
  const now = new Date().toISOString()
  return {
    schemaVersion: VALIDATION_SCHEMA_VERSION,
    id: `validation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    startedAt: now,
    endedAt: null,
    status: 'interrupted' as const,
    lesson: {
      id: lesson.id,
      title: lesson.title,
      bpm: lesson.bpm,
      speedPercent,
      durationBeats: Math.max(...lesson.notes.map((note) => note.beat + note.duration), 0),
      mode,
      targets: lesson.notes.map((note) => ({
        id: note.id,
        sourceNoteId: note.sourceNoteId,
        midi: note.midi,
        string: note.string,
        fret: note.fret,
        beat: note.beat,
        duration: note.duration,
        technique: note.technique,
        requiredMidis: note.requiredMidis,
        requiredPitchClasses: note.requiredPitchClasses,
      })),
    },
    playback,
    calibrationMs,
    audio,
    attempts: [],
    frames: [],
    frameCount: 0,
    truncatedFrames: 0,
  } satisfies ValidationTelemetrySession
}

export class ValidationTelemetryRecorder {
  private readonly session: ValidationTelemetrySession
  private lastStoredFrameAt = Number.NEGATIVE_INFINITY

  constructor(session: ValidationTelemetrySession) {
    this.session = session
  }

  get id() { return this.session.id }
  get value() { return this.session }

  recordFrame(frame: InputTelemetryFrame) {
    const elapsed = Math.max(0, frame.capturedAtPerformanceMs - this.startedPerformanceMs)
    // Keep all onsets and a 20 Hz baseline. This is compact enough for long
    // sessions while preserving the evidence needed to inspect false positives.
    if (!frame.onset && elapsed - this.lastStoredFrameAt < 50) return
    this.lastStoredFrameAt = elapsed
    this.session.frameCount += 1
    if (this.session.frames.length >= VALIDATION_MAX_FRAMES) {
      this.session.truncatedFrames += 1
      return
    }
    this.session.frames.push({
      source: frame.source,
      tMs: Math.round(elapsed * 10) / 10,
      audioSeconds: frame.capturedAtAudioSeconds,
      level: round(frame.level, 6),
      pitchMidi: frame.pitchMidi,
      frequencyHz: frame.frequencyHz === null ? null : round(frame.frequencyHz, 3),
      cents: frame.cents,
      confidence: frame.confidence === null ? null : round(frame.confidence, 4),
      onset: frame.onset,
      analysisLatencyMs: frame.analysisLatencyMs === null ? null : round(frame.analysisLatencyMs, 3),
      polyphonicMidis: [...frame.polyphonicMidis],
    })
  }

  recordAttempts(attempts: NoteAttempt[]) {
    this.session.attempts = attempts.map((attempt) => ({
      noteId: attempt.noteId,
      expectedMidi: attempt.expectedMidi,
      playedMidi: attempt.playedMidi,
      playedMidis: attempt.playedMidis ? [...attempt.playedMidis] : undefined,
      missingRoles: attempt.missingRoles ? [...attempt.missingRoles] : undefined,
      kind: attempt.kind,
      deltaMs: attempt.deltaMs,
      rawDeltaMs: attempt.rawDeltaMs,
      hardwareOffsetMs: attempt.hardwareOffsetMs,
      correctPitch: attempt.correctPitch,
      capturedAtPerformanceMs: attempt.capturedAtPerformanceMs,
    }))
  }

  updateAudio(audio: ValidationAudioSnapshot) {
    this.session.audio = audio
  }

  finish(status: ValidationSessionStatus = 'completed') {
    this.session.status = status
    this.session.endedAt = new Date().toISOString()
    return this.session
  }

  private get startedPerformanceMs() {
    // Performance timestamps are monotonic and cannot be reconstructed from an
    // ISO timestamp. The first recorded frame becomes the local origin.
    if (!Number.isFinite(this.originPerformanceMs)) this.originPerformanceMs = performance.now()
    return this.originPerformanceMs
  }

  private originPerformanceMs = performance.now()
}

export function snapshotInputDiagnostics({
  status,
  diagnostics,
  sourceMode,
  selectedInputDeviceId,
  selectedOutputDeviceId,
  asioDriver,
}: {
  status: string
  diagnostics: InputDiagnostics
  sourceMode: string
  selectedInputDeviceId: string
  selectedOutputDeviceId: string
  asioDriver: string
}): ValidationAudioSnapshot {
  return {
    status,
    backend: diagnostics.audioBackend,
    sourceMode,
    inputChannel: diagnostics.activeInputChannel,
    selectedInputDeviceId,
    selectedOutputDeviceId,
    asioDriver,
    sampleRate: diagnostics.sampleRate,
    inputSampleRate: diagnostics.inputSampleRate,
    windowSize: diagnostics.windowSize,
    hopSize: diagnostics.hopSize,
    cadenceMs: diagnostics.cadenceMs,
    deviceLatencyMs: diagnostics.deviceLatencyMs,
    baseLatencyMs: diagnostics.baseLatencyMs,
    outputLatencyMs: diagnostics.outputLatencyMs,
    monitoringLatencyMs: diagnostics.monitoringLatencyMs,
    analysisLatencyMs: diagnostics.analysisLatencyMs,
    droppedWindows: diagnostics.droppedWindows,
    signalQuality: diagnostics.signalQuality,
  }
}

export function summarizeValidationSessions(sessions: ValidationTelemetrySession[]): ValidationTelemetrySummary {
  const last = [...sessions].sort((left, right) => right.startedAt.localeCompare(left.startedAt))[0]
  return {
    sessions: sessions.length,
    completed: sessions.filter((session) => session.status === 'completed').length,
    frames: sessions.reduce((sum, session) => sum + session.frameCount, 0),
    attempts: sessions.reduce((sum, session) => sum + session.attempts.length, 0),
    lastSessionAt: last?.startedAt ?? null,
  }
}

export function serializeValidationExport(sessions: ValidationTelemetrySession[]) {
  return JSON.stringify({
    format: 'riffpath-validation-telemetry',
    schemaVersion: VALIDATION_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    privacy: { audioSamplesIncluded: false, note: 'Structured detector telemetry only; no microphone audio is included.' },
    sessions,
  }, null, 2)
}

export function validationCsv(sessions: ValidationTelemetrySession[]) {
  const rows = [[
    'sessionId', 'lessonId', 'lessonTitle', 'sessionStatus', 'startedAt', 'frameIndex', 'tMs', 'source',
    'level', 'pitchMidi', 'frequencyHz', 'cents', 'confidence', 'onset', 'analysisLatencyMs', 'polyphonicMidis',
  ]]
  sessions.forEach((session) => session.frames.forEach((frame, index) => rows.push([
    session.id, session.lesson.id, session.lesson.title, session.status, session.startedAt, String(index), String(frame.tMs), frame.source,
    String(frame.level), nullable(frame.pitchMidi), nullable(frame.frequencyHz), nullable(frame.cents), nullable(frame.confidence),
    String(frame.onset), nullable(frame.analysisLatencyMs), frame.polyphonicMidis.join('|'),
  ])))
  return rows.map((row) => row.map(csvCell).join(',')).join('\n')
}

function nullable(value: number | null | undefined) { return value === null || value === undefined ? '' : String(value) }
function round(value: number, decimals: number) { const factor = 10 ** decimals; return Math.round(value * factor) / factor }
function csvCell(value: string) { return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value }
