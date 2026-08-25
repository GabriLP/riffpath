import { afterEach, describe, expect, it, vi } from 'vitest'
import { optimizeTabWithNativeCore } from './nativeTabOptimizer'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('native tab optimizer bridge', () => {
  it('merges native string and fret assignments without replacing pitch evidence', async () => {
    vi.stubGlobal('window', { riffPath: {
      optimizeTab: vi.fn().mockResolvedValue({ version: '1', engine: 'riffpath-rust-dp', playableNotes: 1, evidenceApplied: 0, notes: [{ noteIndex: 0, string: 3, fret: 5, assignmentConfidence: .9, evidenceSources: [], reviewReason: null }] }),
    } })
    const input = [{ startTimeSeconds: 0, durationSeconds: .4, pitchMidi: 60, amplitude: .8, pitchBends: [], confidence: .73 }]
    const result = await optimizeTabWithNativeCore(input, [])
    expect(result?.[0]).toMatchObject({ pitchMidi: 60, confidence: .73, string: 3, fret: 5 })
  })

  it('returns null when the native sidecar is unavailable', async () => {
    expect(await optimizeTabWithNativeCore([], [])).toBeNull()
  })
})
