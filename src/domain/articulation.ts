export type ArticulationFrame = {
  capturedAtPerformanceMs: number
  midi: number | null
  level: number
}

export type ArticulationEvent = {
  id: string
  midi: number
  startedAtPerformanceMs: number
  endedAtPerformanceMs: number
  durationMs: number
  peakLevel: number
  sustainRatio: number
  decayDb: number
  frameCount: number
}

export type ArticulationTarget = {
  mode: 'muted' | 'sustain'
  label: string
  targetAccuracy: number
  minDurationMs?: number
  maxDurationMs?: number
  minSustainRatio?: number
  maxSustainRatio?: number
}

type ActiveArticulation = {
  midi: number
  startedAtPerformanceMs: number
  lastVoicedAtPerformanceMs: number
  peakLevel: number
  levels: number[]
}

type PendingPitch = {
  midi: number
  startedAtPerformanceMs: number
  lastAtPerformanceMs: number
  levels: number[]
}

export type ArticulationTrackerState = {
  active: ActiveArticulation | null
  pendingPitch: PendingPitch | null
  sequence: number
}

export function createArticulationTracker(): ArticulationTrackerState {
  return { active: null, pendingPitch: null, sequence: 0 }
}

export function advanceArticulation(
  state: ArticulationTrackerState,
  frame: ArticulationFrame,
  releaseGapMs = 90,
): { state: ArticulationTrackerState; event: ArticulationEvent | null } {
  const level = Math.max(0, frame.level)
  if (!state.active) {
    if (frame.midi === null) return { state, event: null }
    return { state: { ...state, active: startActive(frame.midi, frame.capturedAtPerformanceMs, level), pendingPitch: null }, event: null }
  }

  if (frame.midi === state.active.midi) {
    return {
      state: {
        ...state,
        active: {
          ...state.active,
          lastVoicedAtPerformanceMs: frame.capturedAtPerformanceMs,
          peakLevel: Math.max(state.active.peakLevel, level),
          levels: [...state.active.levels.slice(-95), level],
        },
        pendingPitch: null,
      },
      event: null,
    }
  }

  if (frame.midi !== null) {
    const pendingPitch = state.pendingPitch?.midi === frame.midi
      ? {
          ...state.pendingPitch,
          lastAtPerformanceMs: frame.capturedAtPerformanceMs,
          levels: [...state.pendingPitch.levels, level],
        }
      : {
          midi: frame.midi,
          startedAtPerformanceMs: frame.capturedAtPerformanceMs,
          lastAtPerformanceMs: frame.capturedAtPerformanceMs,
          levels: [level],
        }
    const confirmed = pendingPitch.levels.length >= 3
      || pendingPitch.lastAtPerformanceMs - pendingPitch.startedAtPerformanceMs >= 32
    if (!confirmed) return { state: { ...state, pendingPitch }, event: null }

    const sequence = state.sequence + 1
    return {
      state: { active: startActiveFromPending(pendingPitch), pendingPitch: null, sequence },
      event: finishActive(state.active, sequence),
    }
  }

  const envelopeFloor = Math.max(.008, state.active.peakLevel * .035)
  if (level >= envelopeFloor) {
    return {
      state: {
        ...state,
        active: {
          ...state.active,
          lastVoicedAtPerformanceMs: frame.capturedAtPerformanceMs,
          levels: [...state.active.levels.slice(-95), level],
        },
        pendingPitch: null,
      },
      event: null,
    }
  }

  if (frame.capturedAtPerformanceMs - state.active.lastVoicedAtPerformanceMs < releaseGapMs) {
    return { state: { ...state, pendingPitch: null }, event: null }
  }

  const sequence = state.sequence + 1
  return { state: { active: null, pendingPitch: null, sequence }, event: finishActive(state.active, sequence) }
}

export function evaluateArticulation(event: ArticulationEvent, target: ArticulationTarget) {
  if (target.minDurationMs !== undefined && event.durationMs < target.minDurationMs) return false
  if (target.maxDurationMs !== undefined && event.durationMs > target.maxDurationMs) return false
  if (target.minSustainRatio !== undefined && event.sustainRatio < target.minSustainRatio) return false
  if (target.maxSustainRatio !== undefined && event.sustainRatio > target.maxSustainRatio) return false
  return true
}

export function idealArticulationEvent(target: ArticulationTarget | undefined, midi: number, startedAtPerformanceMs: number): ArticulationEvent {
  const muted = target?.mode === 'muted'
  const durationMs = muted
    ? Math.max(70, (target?.maxDurationMs ?? 300) * .65)
    : Math.max(220, (target?.minDurationMs ?? 200) * 1.25)
  const sustainRatio = muted
    ? Math.max(.08, (target?.maxSustainRatio ?? .4) * .65)
    : Math.min(.9, Math.max(.55, (target?.minSustainRatio ?? .4) + .18))
  return {
    id: `sim-art-${Math.round(startedAtPerformanceMs)}`,
    midi,
    startedAtPerformanceMs,
    endedAtPerformanceMs: startedAtPerformanceMs + durationMs,
    durationMs,
    peakLevel: .5,
    sustainRatio,
    decayDb: 20 * Math.log10(sustainRatio),
    frameCount: 12,
  }
}

function startActive(midi: number, capturedAtPerformanceMs: number, level: number): ActiveArticulation {
  return {
    midi,
    startedAtPerformanceMs: capturedAtPerformanceMs,
    lastVoicedAtPerformanceMs: capturedAtPerformanceMs,
    peakLevel: level,
    levels: [level],
  }
}

function startActiveFromPending(pending: PendingPitch): ActiveArticulation {
  return {
    midi: pending.midi,
    startedAtPerformanceMs: pending.startedAtPerformanceMs,
    lastVoicedAtPerformanceMs: pending.lastAtPerformanceMs,
    peakLevel: Math.max(...pending.levels),
    levels: pending.levels,
  }
}

function finishActive(active: ActiveArticulation, sequence: number): ArticulationEvent {
  const lateStart = Math.max(0, Math.floor(active.levels.length * .66))
  const lateLevels = active.levels.slice(lateStart)
  const lateAverage = average(lateLevels)
  const sustainRatio = active.peakLevel > 0 ? clamp(lateAverage / active.peakLevel, 0, 1) : 0
  const decayDb = Math.max(-60, Math.min(0, 20 * Math.log10(Math.max(.001, sustainRatio))))
  return {
    id: `art-${sequence}`,
    midi: active.midi,
    startedAtPerformanceMs: active.startedAtPerformanceMs,
    endedAtPerformanceMs: active.lastVoicedAtPerformanceMs,
    durationMs: Math.max(0, active.lastVoicedAtPerformanceMs - active.startedAtPerformanceMs),
    peakLevel: active.peakLevel,
    sustainRatio,
    decayDb,
    frameCount: active.levels.length,
  }
}

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value))
}
