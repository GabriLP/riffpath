export type AsioClockSync = { offsetMs: number | null }

export function createAsioClockSync(): AsioClockSync {
  return { offsetMs: null }
}

export function synchronizeAsioReady(hostTimeMs: number, receivedAtPerformanceMs: number): AsioClockSync {
  return { offsetMs: receivedAtPerformanceMs - hostTimeMs }
}

export function mapAsioTelemetryTime(
  sync: AsioClockSync,
  event: { capturedAtMs: number; sentAtMs: number },
  receivedAtPerformanceMs: number,
) {
  const observedOffset = receivedAtPerformanceMs - event.sentAtMs
  const offsetMs = sync.offsetMs === null ? observedOffset : Math.min(sync.offsetMs, observedOffset)
  return {
    sync: { offsetMs },
    capturedAtPerformanceMs: event.capturedAtMs + offsetMs,
    transportLatencyMs: Math.max(0, receivedAtPerformanceMs - (event.sentAtMs + offsetMs)),
  }
}
