export function centeredFramePerformanceMs(frameEndPerformanceMs: number, windowSize: number, sampleRate: number) {
  if (!Number.isFinite(frameEndPerformanceMs) || windowSize <= 0 || sampleRate <= 0) return frameEndPerformanceMs
  return frameEndPerformanceMs - (windowSize / sampleRate) * 500
}

export function rmsLevel(samples: Float32Array) {
  if (!samples.length) return 0
  let sum = 0
  for (const sample of samples) sum += sample * sample
  return Math.sqrt(sum / samples.length)
}
