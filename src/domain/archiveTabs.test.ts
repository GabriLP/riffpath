import { describe, expect, it } from 'vitest'
// @ts-expect-error Electron runtime helper is intentionally CommonJS.
import archiveTabs from '../../electron/archiveTabs.cjs'

const { downloadArchiveTab, normalizeArchiveTabCandidate, safeTabFile, sniffTab } = archiveTabs

describe('open tablature downloads', () => {
  it('accepts semantic tab formats and rejects unsafe or oversized files', () => {
    expect(safeTabFile({ name: 'song.gp5', size: 2000, source: 'original' })).toMatchObject({ extension: '.gp5' })
    expect(safeTabFile({ name: '../song.gp5', size: 2000 })).toBeNull()
    expect(safeTabFile({ name: 'song.pdf', size: 2000 })).toBeNull()
    expect(safeTabFile({ name: 'song.mid', size: 65 * 1024 * 1024 })).toBeNull()
  })

  it('only exposes direct downloads with declared open or public-domain rights', () => {
    const file = { name: 'song.musicxml', size: '2000', source: 'original' }
    expect(normalizeArchiveTabCandidate('open', { metadata: { licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }, files: [file] }).downloadable).toBe(true)
    expect(normalizeArchiveTabCandidate('unknown', { metadata: {}, files: [file] }).downloadable).toBe(false)
  })

  it('revalidates metadata and sniffs the downloaded format before importing', async () => {
    const midi = Buffer.from('4d546864000000060001000101e04d54726b0000000400ff2f00', 'hex')
    const metadata = { metadata: { licenseurl: 'https://creativecommons.org/licenses/by/4.0/', title: 'Open tab' }, files: [{ name: 'song.mid', size: String(midi.length), source: 'original' }] }
    const result = await downloadArchiveTab({
      identifier: 'open-tab', fileName: 'song.mid',
      fetchImpl: async (url: string) => url.includes('/metadata/') ? new Response(JSON.stringify(metadata)) : new Response(midi, { headers: { 'content-length': String(midi.length) } }),
    })
    expect(result).toMatchObject({ name: 'song.mid', mimeType: 'audio/midi' })
    expect(sniffTab(Buffer.from(result.bytes), '.mid')).toBe(true)
  })
})
