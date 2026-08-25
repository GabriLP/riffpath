import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// @ts-expect-error Electron runtime module is intentionally CommonJS.
import scanner from '../../electron/vst3Scanner.cjs'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })))

describe('isolated VST3 scanner', () => {
  it('uses the standard per-user and system VST3 roots on Linux', () => {
    expect(scanner.standardVst3Directories({ HOME: '/home/player' }, 'linux')).toEqual([
      path.resolve('/home/player/.vst3'), path.resolve('/usr/local/lib/vst3'), path.resolve('/usr/lib/vst3'),
    ])
  })

  it('reads moduleinfo without loading the third-party binary in Electron', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'riffpath-vst-')); roots.push(root)
    const plugin = path.join(root, 'Vendor', 'Fixture.vst3'); const resources = path.join(plugin, 'Contents', 'Resources'); const binaries = path.join(plugin, 'Contents', 'x86_64-win')
    fs.mkdirSync(resources, { recursive: true }); fs.mkdirSync(binaries, { recursive: true })
    fs.writeFileSync(path.join(binaries, 'Fixture.vst3'), Buffer.from('MZ-fixture'))
    fs.writeFileSync(path.join(resources, 'moduleinfo.json'), JSON.stringify({ 'Factory Info': { Vendor: 'Fixture Audio', Version: '1.2.3' }, Classes: [{ CID: '00112233445566778899AABBCCDDEEFF', Name: 'Fixture Drive', Category: 'Audio Module Class', 'Sub Categories': ['Fx', 'Distortion'] }] }))
    const descriptors = await scanner.scanVst3({ roots: [root] })
    expect(descriptors[0]).toMatchObject({ classId: '00112233445566778899AABBCCDDEEFF', name: 'Fixture Drive', vendor: 'Fixture Audio', architecture: 'x64', status: 'metadata-only', liveCompatible: false })
  })
})
