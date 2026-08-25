import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// @ts-expect-error Electron runtime module is intentionally CommonJS.
import backup from '../../electron/backupV2.cjs'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })))

describe('backup v2 restore staging', () => {
  it('verifies before replacement and preserves a recoverable pre-restore copy', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'riffpath-restore-')); roots.push(root); const data = path.join(root, 'data'); fs.mkdirSync(path.join(data, 'song-library'), { recursive: true })
    fs.writeFileSync(path.join(data, 'riffpath.db'), 'backup-database'); fs.writeFileSync(path.join(data, 'song-library', 'manifest.json'), '{"version":1}')
    const destination = path.join(root, 'backup.riffpath'); await backup.exportBackupV2({ userDataPath: data, destination })
    fs.writeFileSync(path.join(data, 'riffpath.db'), 'current-database')
    const staged = await backup.stageBackupV2({ filePath: destination, userDataPath: data }); expect(staged.restartRequired).toBe(true)
    const applied = backup.applyPendingRestore(data)
    expect(fs.readFileSync(path.join(data, 'riffpath.db'), 'utf8')).toBe('backup-database')
    expect(fs.readFileSync(path.join(data, applied.recoveryDirectory, 'riffpath.db'), 'utf8')).toBe('current-database')
  })
})
