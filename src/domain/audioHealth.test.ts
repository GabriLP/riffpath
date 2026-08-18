import { describe, expect, it } from 'vitest'
import { assessAudioHealth } from './audioHealth'

describe('audio health', () => {
  it('marks a low latency single-device route as ready', () => {
    const result = assessAudioHealth({ monitoringLatencyMs: 9.4, profile: 'low-latency', splitDeviceRoute: false, sampleRate: 48_000, inputSampleRate: 48_000, droppedWindows: 0 })
    expect(result.grade).toBe('excellent')
    expect(result.score).toBe(100)
  })

  it('keeps a split route usable but explains the tradeoff', () => {
    const result = assessAudioHealth({ monitoringLatencyMs: 17, profile: 'low-latency', splitDeviceRoute: true, sampleRate: 48_000, inputSampleRate: 48_000, droppedWindows: 0 })
    expect(result.grade).toBe('good')
    expect(result.recommendations.join(' ')).toContain('FiiO')
  })

  it('flags high latency, resampling and dropped analysis windows', () => {
    const result = assessAudioHealth({ monitoringLatencyMs: 31, profile: 'compatible', splitDeviceRoute: false, sampleRate: 48_000, inputSampleRate: 44_100, droppedWindows: 40 })
    expect(result.grade).toBe('high')
    expect(result.score).toBeLessThan(50)
    expect(result.recommendations.join(' ')).toContain('48 kHz')
  })
})
