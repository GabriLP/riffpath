import { describe, expect, it } from 'vitest'
import { createAsioClockSync, mapAsioTelemetryTime, synchronizeAsioReady } from './asioTimeline'

describe('ASIO host clock synchronization', () => {
  it('maps source time instead of IPC receipt time', () => {
    const ready = synchronizeAsioReady(120, 1_020)
    const mapped = mapAsioTelemetryTime(ready, { capturedAtMs: 200, sentAtMs: 245 }, 1_150)
    expect(mapped.capturedAtPerformanceMs).toBe(1_100)
    expect(mapped.transportLatencyMs).toBe(5)
  })

  it('learns the lowest observed transport offset and never moves captures later because of IPC jitter', () => {
    const first = mapAsioTelemetryTime(createAsioClockSync(), { capturedAtMs: 50, sentAtMs: 80 }, 1_000)
    const delayed = mapAsioTelemetryTime(first.sync, { capturedAtMs: 100, sentAtMs: 130 }, 1_070)
    const faster = mapAsioTelemetryTime(delayed.sync, { capturedAtMs: 150, sentAtMs: 180 }, 1_095)
    expect(first.sync.offsetMs).toBe(920)
    expect(delayed.sync.offsetMs).toBe(920)
    expect(faster.sync.offsetMs).toBe(915)
    expect(faster.capturedAtPerformanceMs).toBe(1_065)
  })
})
