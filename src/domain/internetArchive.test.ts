import { describe, expect, it } from 'vitest'
// @ts-expect-error Electron runtime module is intentionally CommonJS.
import archive from '../../electron/internetArchive.cjs'

const { classifyArchiveRights, normalizeArchiveCandidate, rankArchiveFiles, safeArchiveFile, sniffAudio } = archive

describe('Internet Archive adapter', () => {
  it('classifies open, public-domain, unknown and restricted rights', () => {
    expect(classifyArchiveRights({ licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }).status).toBe('open-license')
    expect(classifyArchiveRights({ rights: 'Public Domain' }).status).toBe('public-domain')
    expect(classifyArchiveRights({}).status).toBe('unknown')
    expect(classifyArchiveRights({ rights: 'All rights reserved' }).status).toBe('restricted')
  })

  it('prefers original lossless files and excludes metadata-only items', () => {
    const files = rankArchiveFiles([{ name: 'song.mp3', size: '2000', source: 'original' }, { name: 'song.flac', size: '4000', source: 'original' }, { name: 'song.wav', size: '5000', source: 'derivative' }, { name: 'info.xml', size: '1000' }])
    expect(files.map((file: { name: string }) => file.name)).toEqual(['song.flac', 'song.mp3', 'song.wav'])
    expect(normalizeArchiveCandidate('empty', { metadata: { title: 'Empty' }, files: [{ name: 'meta.sqlite', size: '1000' }] }).downloadable).toBe(false)
  })

  it('rejects malicious names, oversized audio and false magic bytes', () => {
    expect(safeArchiveFile({ name: '../song.mp3', size: 1000 })).toBeNull()
    expect(safeArchiveFile({ name: 'song.mp3', size: 1024 ** 3 + 1 })).toBeNull()
    expect(sniffAudio(Buffer.from('not an mp3 file at all'), '.mp3')).toBe(false)
    expect(sniffAudio(Buffer.from('494433040000000000000000', 'hex'), '.mp3')).toBe(true)
  })
})
