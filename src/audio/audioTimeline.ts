export function audioTimeToPerformanceMs(context: AudioContext, audioTimeSeconds: number) {
  const timestamp = context.getOutputTimestamp?.()
  const contextTime = timestamp?.contextTime
  const performanceTime = timestamp?.performanceTime
  if (typeof contextTime === 'number' && typeof performanceTime === 'number' && Number.isFinite(contextTime) && Number.isFinite(performanceTime)) {
    return performanceTime + (audioTimeSeconds - contextTime) * 1_000
  }
  return performance.now() + (audioTimeSeconds - context.currentTime) * 1_000
}

/**
 * Maps an AudioContext time to the JS scheduling clock, before output-device
 * latency. Exercise scoring uses this anchor and then removes the measured
 * output + input path exactly once.
 */
export function audioTimeToSchedulingPerformanceMs(context: AudioContext, audioTimeSeconds: number) {
  return performance.now() + (audioTimeSeconds - context.currentTime) * 1_000
}

export function performanceMsToBeat(
  performanceTimeMs: number,
  anchorPerformanceMs: number,
  anchorBeat: number,
  bpm: number,
  speed: number,
) {
  return anchorBeat + ((performanceTimeMs - anchorPerformanceMs) / 1_000) * (bpm / 60) * speed
}
