import { describe, expect, it } from 'vitest'
import { calibrationFromLoopback } from './hardwareLoopback'

describe('hardware loopback calibration', () => {
  it('accepts a stable measured path', () => {
    expect(calibrationFromLoopback({ passed: true, offsetMs: 23.4, jitterMs: 1.8, playbackLatencyMs: 7.2, bufferMs: 2.7, driver: 'Focusrite USB ASIO', inputChannel: 2, sampleRate: 48_000 })).toMatchObject({ offsetMs: 23.4, playbackLatencyMs: 7.2, inputLatencyMs: 16.2, bufferMs: 2.7, jitterMs: 1.8, inputChannel: 2 })
  })

  it('does not pretend that an old full-path calibration measured input latency', () => {
    expect(calibrationFromLoopback({ passed: true, offsetMs: 23.4, jitterMs: 1.8, driver: 'Focusrite USB ASIO', inputChannel: 2, sampleRate: 48_000 })?.inputLatencyMs).toBeNull()
  })

  it('rejects a failed or unstable measurement', () => {
    expect(calibrationFromLoopback({ passed: false, offsetMs: 22, jitterMs: 1, driver: 'x', sampleRate: 48_000 })).toBeNull()
    expect(calibrationFromLoopback({ passed: true, offsetMs: 22, jitterMs: 12, driver: 'x', sampleRate: 48_000 })).toBeNull()
  })
})
