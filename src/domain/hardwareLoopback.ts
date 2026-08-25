export type HardwareLoopbackCalibration = {
  offsetMs: number
  jitterMs: number
  playbackLatencyMs: number | null
  inputLatencyMs: number | null
  bufferMs: number | null
  driver: string
  inputChannel: 1 | 2
  sampleRate: number
  measuredAt: string
}

const STORAGE_KEY = 'riffpath-hardware-loopback'

export function calibrationFromLoopback(result: { passed: boolean; offsetMs: number; jitterMs: number; playbackLatencyMs?: number; bufferMs?: number; driver: string; inputChannel?: number; sampleRate: number }): HardwareLoopbackCalibration | null {
  if (!result.passed || !Number.isFinite(result.offsetMs) || result.offsetMs < 0 || result.offsetMs > 250 || !Number.isFinite(result.jitterMs) || result.jitterMs > 8) return null
  const playbackLatencyMs = Number.isFinite(result.playbackLatencyMs) && result.playbackLatencyMs! >= 0
    ? Math.round(result.playbackLatencyMs! * 10) / 10
    : null
  const inputLatencyMs = playbackLatencyMs === null
    ? null
    : Math.round(Math.max(0, result.offsetMs - playbackLatencyMs) * 10) / 10
  return {
    offsetMs: Math.round(result.offsetMs * 10) / 10,
    jitterMs: Math.round(result.jitterMs * 10) / 10,
    playbackLatencyMs,
    inputLatencyMs,
    bufferMs: Number.isFinite(result.bufferMs) && result.bufferMs! >= 0 ? Math.round(result.bufferMs! * 10) / 10 : null,
    driver: result.driver,
    inputChannel: result.inputChannel === 1 ? 1 : 2,
    sampleRate: result.sampleRate,
    measuredAt: new Date().toISOString(),
  }
}

export function readHardwareLoopback(): HardwareLoopbackCalibration | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!value || typeof value !== 'object' || !Number.isFinite(value.offsetMs) || !Number.isFinite(value.jitterMs)) return null
    return {
      ...value,
      playbackLatencyMs: Number.isFinite(value.playbackLatencyMs) ? value.playbackLatencyMs : null,
      inputLatencyMs: Number.isFinite(value.inputLatencyMs) ? value.inputLatencyMs : null,
      bufferMs: Number.isFinite(value.bufferMs) ? value.bufferMs : null,
    } as HardwareLoopbackCalibration
  } catch {
    return null
  }
}

export function saveHardwareLoopback(value: HardwareLoopbackCalibration | null) {
  if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  else localStorage.removeItem(STORAGE_KEY)
}
