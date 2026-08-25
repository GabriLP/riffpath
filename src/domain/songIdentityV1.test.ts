import { describe, expect, it } from 'vitest'
// @ts-expect-error Electron runtime module is intentionally CommonJS.
import { chooseIdentity, filenameIdentity, normalizedText } from '../../electron/songIdentity.cjs'

describe('SongIdentity v1', () => {
  it('combines tags and a strong fingerprint without losing the version', () => {
    const result = chooseIdentity({
      tags: { artist: 'Rage Against the Machine', title: 'Killing in the Name' }, filename: filenameIdentity('track01.mp3'), fingerprint: { durationMs: 313_000 },
      acoustIdCandidates: [{ artist: 'Rage Against the Machine', title: 'Killing in the Name', versionKind: 'studio', durationMs: 313_000, score: .97, recordingMbid: 'recording', acoustid: 'acoustid' }], catalogCandidates: [],
    })
    expect(result).toMatchObject({ artist: 'Rage Against the Machine', title: 'Killing in the Name', versionKind: 'studio', recordingMbid: 'recording', status: 'confirmed' })
    expect(result.confidence).toBeGreaterThan(.94)
  })

  it('requires confirmation for two close fingerprint matches', () => {
    const result = chooseIdentity({ tags: {}, filename: filenameIdentity('Artist - Song.mp3'), fingerprint: { durationMs: 200_000 }, catalogCandidates: [], acoustIdCandidates: [
      { artist: 'Artist', title: 'Song', versionKind: 'studio', durationMs: 200_000, score: .91 }, { artist: 'Artist', title: 'Song live', versionKind: 'live', durationMs: 202_000, score: .88 },
    ] })
    expect(result.status).toBe('needs-confirmation')
  })

  it('normalizes accented metadata and detects live filenames', () => {
    expect(normalizedText('Canzóne déjà-vu')).toBe('canzone deja vu')
    expect(filenameIdentity('Band - Brano (Live).flac')).toMatchObject({ artist: 'Band', title: 'Brano (Live)', versionKind: 'live' })
  })
})
