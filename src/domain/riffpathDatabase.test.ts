import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// @ts-expect-error Electron runtime module is intentionally CommonJS.
import databaseModule from '../../electron/riffpathDatabase.cjs'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })))

describe('riffpath.db migrations', () => {
  it('is idempotent and enforces the v1 entities', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'riffpath-db-')); roots.push(root); const dbPath = path.join(root, 'riffpath.db')
    let store = databaseModule.createRiffPathDatabase(dbPath)
    expect(store.schemaVersion).toBe(1)
    const tables = store.database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row: { name: string }) => row.name)
    expect(tables).toEqual(expect.arrayContaining(['songs', 'identities', 'assets', 'sources', 'tab_documents', 'tab_versions', 'sections', 'lessons', 'attempts', 'skill_mastery', 'song_mastery', 'tone_rigs', 'settings']))
    store.setSetting('test', { enabled: true }); store.close()
    store = databaseModule.createRiffPathDatabase(dbPath)
    expect(store.getSetting('test')).toEqual({ enabled: true })
    expect(store.database.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get().count).toBe(1)
    store.close()
  })
})
