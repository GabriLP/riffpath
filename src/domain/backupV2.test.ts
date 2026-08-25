import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// @ts-expect-error Electron runtime module is intentionally CommonJS.
import backup from '../../electron/backupV2.cjs'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })))

describe('backup v2', () => {
  it('streams database, manifest and assets with a verifiable index', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'riffpath-backup-')); roots.push(root)
    fs.mkdirSync(path.join(root, 'data', 'song-library', 'audio'), { recursive: true })
    fs.writeFileSync(path.join(root, 'data', 'riffpath.db'), Buffer.from('sqlite-fixture'))
    fs.writeFileSync(path.join(root, 'data', 'song-library', 'manifest.json'), '{}')
    fs.writeFileSync(path.join(root, 'data', 'song-library', 'audio', 'song.mp3'), Buffer.concat([Buffer.from('ID3'), Buffer.alloc(128)]))
    const destination = path.join(root, 'backup.riffpath')
    const result = await backup.exportBackupV2({ userDataPath: path.join(root, 'data'), destination })
    expect(result.manifest.version).toBe(2)
    expect(result.manifest.entries.map((entry: { relativePath: string }) => entry.relativePath)).toEqual(expect.arrayContaining(['riffpath.db', 'song-library/manifest.json', 'song-library/audio/song.mp3']))
    const inspected = await backup.inspectBackupV2(destination)
    expect(inspected.manifest).toEqual(result.manifest)
    expect(fs.readdirSync(root).some((name) => name.endsWith('.part'))).toBe(false)
  })
})
