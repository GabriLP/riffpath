import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const bundledSdk = resolve(root, 'work', 'dotnet-sdk', 'dotnet.exe')
const dotnet = process.env.DOTNET_HOST_PATH || (existsSync(bundledSdk) ? bundledSdk : 'dotnet')
const project = resolve(root, 'tools', 'asio-host', 'RiffPath.AsioHost.csproj')
const output = resolve(root, 'tools', 'asio-host', 'bin', 'win-x64')
const staging = resolve(root, 'work', 'asio-publish-staging')

rmSync(staging, { recursive: true, force: true })
mkdirSync(staging, { recursive: true })
run(['publish', project, '-c', 'Release', '-r', 'win-x64', '--self-contained', 'true', '-o', staging])
mkdirSync(output, { recursive: true })
installGeneratedFile('RiffPath.AsioHost.exe')
installGeneratedFile('RiffPath.AsioHost.pdb')
const test = run([resolve(output, 'RiffPath.AsioHost.exe'), '--self-test'], true)
const result = JSON.parse(test.stdout.trim().split(/\r?\n/).at(-1))
if (!result.passed) throw new Error(`ASIO self-test failed: ${test.stdout}`)
rmSync(staging, { recursive: true, force: true })
console.log(`ASIO ready: ${result.chunkFrames} frame chunks -> ${result.pitchHz} Hz; chord ${result.chordMidis.join('/')}`)

function installGeneratedFile(fileName) {
  const source = resolve(staging, fileName)
  if (!existsSync(source)) return
  const destination = resolve(output, fileName)
  const next = `${destination}.next`
  const previous = `${destination}.previous`
  rmSync(next, { force: true })
  rmSync(previous, { force: true })
  copyFileSync(source, next)
  if (existsSync(destination)) renameSync(destination, previous)
  renameSync(next, destination)
  rmSync(previous, { force: true })
}

function run(args, executableIsFirst = false) {
  const executable = executableIsFirst ? args.shift() : dotnet
  const result = spawnSync(executable, args, { cwd: root, encoding: 'utf8', stdio: executableIsFirst ? 'pipe' : 'inherit', windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr || `${executable} exited with ${result.status}`)
  return result
}
