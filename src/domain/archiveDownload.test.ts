import { afterEach, describe, expect, it } from 'vitest'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// @ts-expect-error Electron runtime module is intentionally CommonJS.
import archive from '../../electron/internetArchive.cjs'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })))
const fixture = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(512, 7)])
const digest = (algorithm: string) => crypto.createHash(algorithm).update(fixture).digest('hex')

describe('verified Archive download', () => {
  it('streams, verifies and atomically completes an audio file', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'riffpath-archive-')); roots.push(root)
    const candidate = { identifier: 'fixture', rightsStatus: 'open-license' }
    const file = { name: 'song.mp3', size: fixture.length, source: 'original', md5: digest('md5'), sha1: digest('sha1') }
    const result = await archive.downloadArchiveFile({ candidate, file, destinationDirectory: root, fetchImpl: async () => new Response(fixture, { headers: { 'content-length': String(fixture.length), 'content-type': 'audio/mpeg' } }) })
    expect(fs.existsSync(result.path)).toBe(true)
    expect(result.sha256).toBe(digest('sha256'))
    expect(fs.readdirSync(root).some((name) => name.endsWith('.part'))).toBe(false)
  })

  it('removes partial files when the Archive checksum is wrong', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'riffpath-archive-')); roots.push(root)
    await expect(archive.downloadArchiveFile({ candidate: { identifier: 'fixture', rightsStatus: 'open-license' }, file: { name: 'song.mp3', size: fixture.length, source: 'original', md5: '0'.repeat(32) }, destinationDirectory: root, fetchImpl: async () => new Response(fixture, { headers: { 'content-length': String(fixture.length) } }) })).rejects.toThrow(/Checksum MD5/)
    expect(fs.readdirSync(root)).toEqual([])
  })
})
