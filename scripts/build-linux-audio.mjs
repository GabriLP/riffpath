import { chmodSync, copyFileSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'

if (process.platform !== 'linux') throw new Error('Il sidecar PipeWire deve essere compilato su Linux.')

const root = resolve(import.meta.dirname, '..')
const cargo = process.env.CARGO || 'cargo'
const manifest = resolve(root, 'tools', 'linux-audio-host', 'Cargo.toml')
const source = resolve(root, 'tools', 'linux-audio-host', 'target', 'release', 'riffpath-audio-host')
const destination = resolve(root, 'tools', 'linux-audio-host', 'bin', `linux-${process.arch}`, 'riffpath-audio-host')

run(cargo, ['build', '--locked', '--release', '--manifest-path', manifest])
mkdirSync(dirname(destination), { recursive: true })
copyFileSync(source, destination)
chmodSync(destination, 0o755)
const test = run(destination, ['--self-test'], true)
const result = JSON.parse(test.stdout.trim().split(/\r?\n/).at(-1))
if (!result.passed) throw new Error(`PipeWire self-test failed: ${test.stdout}`)
console.log(`PipeWire audio host ready: ${result.pitchHz} Hz (${result.engine})`)

function run(executable, args, capture = false) {
  const result = spawnSync(executable, args, { cwd: root, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr || `${executable} exited with ${result.status}`)
  return result
}
