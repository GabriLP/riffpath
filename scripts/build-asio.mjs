import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const bundledSdk = resolve(root, 'work', 'dotnet-sdk', 'dotnet.exe')
const dotnet = process.env.DOTNET_HOST_PATH || (existsSync(bundledSdk) ? bundledSdk : 'dotnet')
const project = resolve(root, 'tools', 'asio-host', 'RiffPath.AsioHost.csproj')
const output = resolve(root, 'tools', 'asio-host', 'bin', 'win-x64')

run(['publish', project, '-c', 'Release', '-r', 'win-x64', '--self-contained', 'true', '-o', output])
const test = run([resolve(output, 'RiffPath.AsioHost.exe'), '--self-test'], true)
const result = JSON.parse(test.stdout.trim().split(/\r?\n/).at(-1))
if (!result.passed) throw new Error(`ASIO self-test failed: ${test.stdout}`)
console.log(`ASIO ready: ${result.chunkFrames} frame chunks -> ${result.pitchHz} Hz; chord ${result.chordMidis.join('/')}`)

function run(args, executableIsFirst = false) {
  const executable = executableIsFirst ? args.shift() : dotnet
  const result = spawnSync(executable, args, { cwd: root, encoding: 'utf8', stdio: executableIsFirst ? 'pipe' : 'inherit', windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr || `${executable} exited with ${result.status}`)
  return result
}
