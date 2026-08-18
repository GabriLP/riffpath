export type CalibrationEstimate = {
  offsetMs: number
  accepted: number[]
  rejected: number[]
  jitterMs: number
}

export function median(values: number[]) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export function estimateCalibrationOffset(samples: number[], minMs = -120, maxMs = 500): CalibrationEstimate {
  const plausible = samples.filter((sample) => Number.isFinite(sample) && sample >= minMs && sample <= maxMs)
  if (!plausible.length) return { offsetMs: 0, accepted: [], rejected: [...samples], jitterMs: 0 }

  const center = median(plausible)
  const deviations = plausible.map((sample) => Math.abs(sample - center))
  const mad = median(deviations)
  const tolerance = Math.max(18, mad * 3)
  const accepted = plausible.filter((sample) => Math.abs(sample - center) <= tolerance)
  const rejected = samples.filter((sample) => !accepted.includes(sample))
  const offsetMs = Math.round(median(accepted))
  const jitterMs = accepted.length
    ? Math.round(Math.sqrt(accepted.reduce((sum, sample) => sum + (sample - offsetMs) ** 2, 0) / accepted.length))
    : 0

  return { offsetMs, accepted, rejected, jitterMs }
}
