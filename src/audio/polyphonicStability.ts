export type PolyphonicStabilityState = {
  candidate: number[]
  candidateFrames: number
  confirmed: number[]
  lastVoicedAtPerformanceMs: number
  lastConsumedEnergyOnsetAtPerformanceMs: number
}

export function createPolyphonicStability(): PolyphonicStabilityState {
  return { candidate: [], candidateFrames: 0, confirmed: [], lastVoicedAtPerformanceMs: Number.NEGATIVE_INFINITY, lastConsumedEnergyOnsetAtPerformanceMs: Number.NEGATIVE_INFINITY }
}

export function advancePolyphonicStability(
  state: PolyphonicStabilityState,
  midis: number[],
  capturedAtPerformanceMs: number,
  energyOnsetAtPerformanceMs: number,
  confirmationFrames = 2,
  minimumPostOnsetMs = 145,
): { state: PolyphonicStabilityState; publish: boolean; onset: boolean; onsetAtPerformanceMs: number } {
  const normalized = [...new Set(midis)].sort((a, b) => a - b)
  if (!normalized.length) {
    const released = capturedAtPerformanceMs - state.lastVoicedAtPerformanceMs >= 150
    return {
      state: released ? { ...state, candidate: [], candidateFrames: 0, confirmed: [] } : state,
      publish: false,
      onset: false,
      onsetAtPerformanceMs: capturedAtPerformanceMs,
    }
  }

  const pendingEnergyOnset = energyOnsetAtPerformanceMs > state.lastConsumedEnergyOnsetAtPerformanceMs
  const onsetAgeMs = capturedAtPerformanceMs - energyOnsetAtPerformanceMs
  if (pendingEnergyOnset && onsetAgeMs >= 0 && onsetAgeMs < minimumPostOnsetMs) {
    return {
      state: { ...state, candidate: [], candidateFrames: 0, lastVoicedAtPerformanceMs: capturedAtPerformanceMs },
      publish: false,
      onset: false,
      onsetAtPerformanceMs: energyOnsetAtPerformanceMs,
    }
  }

  const candidateFrames = similarPitchSets(normalized, state.candidate) ? state.candidateFrames + 1 : 1
  const candidate = normalized
  if (candidateFrames < confirmationFrames) {
    return {
      state: { ...state, candidate, candidateFrames, lastVoicedAtPerformanceMs: capturedAtPerformanceMs },
      publish: false,
      onset: false,
      onsetAtPerformanceMs: capturedAtPerformanceMs,
    }
  }

  const recentEnergyOnset = capturedAtPerformanceMs - energyOnsetAtPerformanceMs <= 240
    && energyOnsetAtPerformanceMs > state.lastConsumedEnergyOnsetAtPerformanceMs
  const onset = recentEnergyOnset || !similarPitchSets(normalized, state.confirmed)
  return {
    state: {
      candidate,
      candidateFrames,
      confirmed: normalized,
      lastVoicedAtPerformanceMs: capturedAtPerformanceMs,
      lastConsumedEnergyOnsetAtPerformanceMs: recentEnergyOnset
        ? energyOnsetAtPerformanceMs
        : state.lastConsumedEnergyOnsetAtPerformanceMs,
    },
    publish: true,
    onset,
    onsetAtPerformanceMs: recentEnergyOnset ? energyOnsetAtPerformanceMs : capturedAtPerformanceMs,
  }
}

export function similarPitchSets(left: number[], right: number[]) {
  if (!left.length || !right.length) return false
  const overlap = left.filter((midi) => right.includes(midi)).length
  return overlap >= Math.min(2, left.length, right.length) && Math.abs(left.length - right.length) <= 2
}
