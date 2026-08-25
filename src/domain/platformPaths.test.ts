import { createRequire } from 'node:module'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const paths = require('../../electron/platformPaths.cjs')

describe('desktop platform paths', () => {
  const root = path.resolve('project')
  const resourcesPath = path.resolve('resources')

  it('keeps the existing Windows sidecars', () => {
    expect(paths.nativeAudioHostPath({ root, resourcesPath, isDevelopment: true, platform: 'win32', arch: 'x64' })).toContain(path.join('asio-host', 'bin', 'win-x64', 'RiffPath.AsioHost.exe'))
    expect(paths.transcriptionCorePath({ root, resourcesPath, isDevelopment: true, platform: 'win32', arch: 'x64' })).toContain(path.join('transcription-core', 'bin', 'win-x64', 'RiffPath.TranscriptionCore.exe'))
  })

  it('resolves Linux ELF sidecars and virtualenv layout', () => {
    expect(paths.nativeAudioHostPath({ root, resourcesPath, isDevelopment: true, platform: 'linux', arch: 'x64' })).toContain(path.join('linux-audio-host', 'bin', 'linux-x64', 'riffpath-audio-host'))
    expect(paths.transcriptionCorePath({ root, resourcesPath, isDevelopment: true, platform: 'linux', arch: 'x64' })).toContain(path.join('transcription-core', 'bin', 'linux-x64', 'riffpath-transcription-core'))
    expect(paths.demucsPythonPath({ root, userDataPath: resourcesPath, isDevelopment: false, platform: 'linux', environment: {} })).toBe(path.join(resourcesPath, 'demucs-runtime', 'bin', 'python'))
  })

  it('allows an explicit system fpcalc override', () => {
    expect(paths.fpcalcPath({ root, resourcesPath, isDevelopment: false, platform: 'linux', environment: { RIFFPATH_FPCALC: '/opt/fpcalc' } })).toBe('/opt/fpcalc')
  })
})
